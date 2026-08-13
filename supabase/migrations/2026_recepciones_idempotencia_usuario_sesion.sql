-- ============================================================================
-- ⚠ SUPERADO — NO aplicar este archivo solo. Ver
-- 2026_recepciones_crear_recepcion_consolidado.sql, que reemplaza por
-- completo la función crear_recepcion definida acá (esta versión no sabe
-- de TAG/Item Code por unidad individual — perdía ese detalle si se
-- aplicaba después de 2026_recepciones_detalle_unidades_individuales.sql,
-- que es exactamente el bug que el archivo consolidado corrige). Se deja
-- este archivo sin borrar solo como referencia histórica de qué se agregó
-- en cada paso — el archivo consolidado ya incluye todo lo de acá
-- (columna client_request_id, índice único, wrapper de compatibilidad).
-- ============================================================================

-- ============================================================================
-- Recepciones: idempotencia + usuario autenticado del servidor
--
-- Corrección mínima sobre 2026_recepciones_lineas_unidades.sql:
--   1) Agrega client_request_id a recepciones y una restricción única.
--   2) Agrega crear_recepcion(jsonb, text) como implementación nueva y
--      conserva crear_recepcion(jsonb) como wrapper de compatibilidad.
--   3) La RPC usa p_usuario (inyectado por /api/recepciones desde la sesión)
--      como responsable real; no confía en recibidoPor del payload.
--   4) Si client_request_id ya existe, devuelve la recepción existente sin
--      crear nuevos NTM ni movimientos.
-- ============================================================================

alter table public.recepciones
  add column if not exists client_request_id text;

create unique index if not exists uq_recepciones_client_request_id
  on public.recepciones (client_request_id);

create or replace function public.crear_recepcion(p_payload jsonb, p_usuario text)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_fecha text := p_payload->>'fecha';
  v_guia text := upper(btrim(coalesce(p_payload->>'guia', '')));
  v_orden_compra text := upper(btrim(coalesce(p_payload->>'ordenCompra', '')));
  v_proveedor_header text := upper(btrim(coalesce(p_payload->>'proveedor', '')));
  v_proyecto text := upper(btrim(coalesce(p_payload->>'proyecto', '')));
  v_recibido_por text := btrim(coalesce(p_usuario, ''));
  v_observaciones text := btrim(coalesce(p_payload->>'observaciones', ''));
  v_client_request_id text := nullif(btrim(coalesce(p_payload->>'client_request_id', p_payload->>'clientRequestId', '')), '');
  v_lineas jsonb := coalesce(p_payload->'lineas', '[]'::jsonb);
  v_linea jsonb;
  v_recepcion public.recepciones%rowtype;
  v_codigo_recepcion text;
  v_now timestamptz := now();
  v_hora text := to_char(v_now, 'HH24:MI:SS');
  v_linea_id uuid;
  v_tipo_control text;
  v_cantidad integer;
  v_unidad_idx integer;
  v_max_noatum integer;
  v_max_mov integer;
  v_codigo_noatum text;
  v_mov_id text;
  v_item_id uuid;
  v_item_row public.items%rowtype;
  v_clasificacion text;
  v_tipo_resguardo text;
  v_frecuencia text;
  v_freq_dias integer;
  v_proxima_fecha text;
  v_proveedor_linea text;
  v_resultado_items jsonb := '[]'::jsonb;
begin
  if v_fecha is null or v_fecha = '' then
    raise exception 'VALIDATION_FAILED: la fecha de la recepción es obligatoria';
  end if;
  if v_guia = '' then
    raise exception 'VALIDATION_FAILED: la guía es obligatoria';
  end if;
  if v_recibido_por = '' then
    raise exception 'VALIDATION_FAILED: usuario autenticado requerido';
  end if;
  if jsonb_array_length(v_lineas) = 0 then
    raise exception 'VALIDATION_FAILED: la recepción debe tener al menos una línea de material';
  end if;

  perform pg_advisory_xact_lock(hashtext('noatum_numeracion_items_movimientos'));

  if v_client_request_id is not null then
    select * into v_recepcion
    from public.recepciones
    where client_request_id = v_client_request_id;

    if found then
      select coalesce(
        jsonb_agg(jsonb_build_object('item', to_jsonb(i), 'movimientoId', m.id) order by i."codigoNoatum"),
        '[]'::jsonb
      ) into v_resultado_items
      from public.items i
      left join public.movimientos m
        on m."itemId" = i.id
       and m.tipo = 'Entrada'
       and m.detalle like 'Recepción ' || v_recepcion.codigo || ' %'
      where i."recepcionCodigo" = v_recepcion.codigo;

      return jsonb_build_object(
        'recepcion', to_jsonb(v_recepcion),
        'items', coalesce(v_resultado_items, '[]'::jsonb),
        'idempotent', true
      );
    end if;
  end if;

  select coalesce(max((regexp_match("codigoNoatum", '^NTM-(\d{6})$'))[1]::integer), 0)
    into v_max_noatum
  from public.items where "codigoNoatum" like 'NTM-%';

  select coalesce(max((regexp_match(id, '(\d+)$'))[1]::integer), 0)
    into v_max_mov
  from public.movimientos;

  v_codigo_recepcion := 'REC-' || lpad(nextval('public.recepcion_numero_seq')::text, 6, '0');

  insert into public.recepciones (codigo, guia, "ordenCompra", proveedor, fecha, proyecto, "recibidoPor", observaciones, client_request_id)
  values (v_codigo_recepcion, v_guia, v_orden_compra, v_proveedor_header, v_fecha, v_proyecto, v_recibido_por, v_observaciones, v_client_request_id)
  returning * into v_recepcion;

  for v_linea in select * from jsonb_array_elements(v_lineas)
  loop
    if coalesce(btrim(v_linea->>'descripcion'), '') = '' then
      raise exception 'VALIDATION_FAILED: la descripción es obligatoria en todas las líneas';
    end if;
    v_proveedor_linea := upper(coalesce(nullif(btrim(v_linea->>'proveedor'), ''), v_proveedor_header));
    if v_proveedor_linea = '' then
      raise exception 'VALIDATION_FAILED: el proveedor es obligatorio';
    end if;
    if coalesce(btrim(v_linea->>'unidad'), '') = '' then
      raise exception 'VALIDATION_FAILED: la unidad de medida es obligatoria';
    end if;
    if coalesce(btrim(v_linea->>'ubicacion'), '') = '' then
      raise exception 'VALIDATION_FAILED: la ubicación es obligatoria';
    end if;
    if coalesce(btrim(v_linea->>'custodia'), '') = '' then
      raise exception 'VALIDATION_FAILED: la custodia es obligatoria';
    end if;
    v_tipo_control := coalesce(v_linea->>'tipoControl', 'cantidad');
    if v_tipo_control not in ('individual', 'cantidad') then
      raise exception 'VALIDATION_FAILED: tipo de control inválido: %', v_tipo_control;
    end if;
    v_cantidad := coalesce((v_linea->>'cantidad')::integer, 0);
    if v_cantidad <= 0 then
      raise exception 'VALIDATION_FAILED: la cantidad debe ser mayor que cero';
    end if;

    v_tipo_resguardo := nullif(btrim(coalesce(v_linea->>'tipoResguardo', '')), '');
    v_frecuencia := case when v_tipo_resguardo is not null then coalesce(v_linea->>'frecuencia', '') else '' end;
    v_clasificacion := case
      when (v_linea->>'requierePreservacion')::boolean is true then 'REQUIERE'
      when (v_linea->>'requierePreservacion')::boolean is false then 'NO_REQUIERE'
      else null
    end;

    insert into public.recepcion_lineas (
      recepcion_id, descripcion, "itemCode", tag, cantidad, unidad, ubicacion, custodia, proveedor,
      "tipoControl", "tipoResguardo", frecuencia, "requierePreservacion", observaciones
    ) values (
      v_recepcion.id, upper(btrim(v_linea->>'descripcion')), upper(btrim(coalesce(v_linea->>'itemCode',''))),
      upper(btrim(coalesce(v_linea->>'tag',''))), v_cantidad, upper(btrim(v_linea->>'unidad')),
      upper(btrim(v_linea->>'ubicacion')), upper(btrim(v_linea->>'custodia')), v_proveedor_linea,
      v_tipo_control, v_tipo_resguardo, v_frecuencia, (v_linea->>'requierePreservacion')::boolean,
      btrim(coalesce(v_linea->>'observaciones', ''))
    ) returning id into v_linea_id;

    for v_unidad_idx in 1..(case when v_tipo_control = 'individual' then v_cantidad else 1 end)
    loop
      v_max_noatum := v_max_noatum + 1;
      v_codigo_noatum := 'NTM-' || lpad(v_max_noatum::text, 6, '0');

      insert into public.items (
        "codigoNoatum", descripcion, proveedor, tag, "itemCode", unidad, ubicacion, custodia, estado,
        "tipoResguardo", frecuencia, guia, "ordenCompra", observaciones,
        linea_recepcion_id, "recepcionCodigo", "tipoControl", "unidadNum", "unidadTotal",
        "clasificacionPreservacion"
      ) values (
        v_codigo_noatum, upper(btrim(v_linea->>'descripcion')), v_proveedor_linea,
        upper(btrim(coalesce(v_linea->>'tag',''))), upper(btrim(coalesce(v_linea->>'itemCode',''))),
        upper(btrim(v_linea->>'unidad')), upper(btrim(v_linea->>'ubicacion')), upper(btrim(v_linea->>'custodia')),
        'Activo', v_tipo_resguardo, v_frecuencia, v_guia, v_orden_compra,
        btrim(coalesce(v_linea->>'observaciones', '')),
        v_linea_id, v_codigo_recepcion, v_tipo_control,
        case when v_tipo_control = 'individual' then v_unidad_idx else null end,
        case when v_tipo_control = 'individual' then v_cantidad else null end,
        coalesce(v_clasificacion, 'PENDIENTE')
      ) returning * into v_item_row;

      v_item_id := v_item_row.id;

      if v_clasificacion is not null then
        insert into public.clasificacion_preservacion_historial (
          item_id, estado_anterior, estado_nuevo, usuario, fecha, hora, observacion
        ) values (
          v_item_id, 'PENDIENTE', v_clasificacion, v_recibido_por, v_fecha, v_hora,
          'Clasificado durante el registro de la recepción'
        );
      end if;

      if v_tipo_resguardo is not null then
        v_freq_dias := coalesce(nullif(regexp_replace(v_frecuencia, '\D', '', 'g'), '')::integer, 0);
        if v_freq_dias > 0 then
          v_proxima_fecha := to_char((v_fecha::date + (v_freq_dias || ' days')::interval), 'YYYY-MM-DD');
        else
          v_proxima_fecha := null;
        end if;
        insert into public.programas_preservacion (
          item_id, frecuencia_dias, tipo_resguardo, protocolos, ultima_fecha, proxima_fecha, estado, activo
        ) values (
          v_item_id, v_freq_dias, v_tipo_resguardo, '', null, v_proxima_fecha, 'En Plazo', 1
        );
      end if;

      v_max_mov := v_max_mov + 1;
      v_mov_id := 'MV-' || lpad(v_max_mov::text, 4, '0');

      insert into public.movimientos (
        id, "itemId", fecha, hora, "fechaHora", tipo, cantidad, usuario, detalle, guia, "ordenCompra", fmr, "pickingTicket", "fotoCount"
      ) values (
        v_mov_id, v_item_id, v_fecha, v_hora, v_fecha || ' ' || v_hora, 'Entrada',
        case when v_tipo_control = 'individual' then 1 else v_cantidad end,
        v_recibido_por,
        'Recepción ' || v_codigo_recepcion || ' · Guía ' || coalesce(nullif(v_guia, ''), '—') || ' · ' || coalesce(nullif(v_proveedor_linea, ''), '—'),
        v_guia, v_orden_compra, '', '', 0
      );

      v_resultado_items := v_resultado_items || jsonb_build_object('item', to_jsonb(v_item_row), 'movimientoId', v_mov_id);
    end loop;
  end loop;

  return jsonb_build_object(
    'recepcion', to_jsonb(v_recepcion),
    'items', v_resultado_items,
    'idempotent', false
  );
end;
$$;

revoke all on function public.crear_recepcion(jsonb, text) from public;
revoke all on function public.crear_recepcion(jsonb, text) from anon;
revoke all on function public.crear_recepcion(jsonb, text) from authenticated;
grant execute on function public.crear_recepcion(jsonb, text) to service_role;

-- Wrapper de compatibilidad para cualquier caller que todavía invoque la
-- firma histórica. Mantiene la función antigua disponible, pero delega en
-- la implementación nueva. El endpoint actualizado usa la firma nueva y
-- pasa el usuario autenticado desde la sesión; este wrapper queda solo para
-- compatibilidad temporal con scripts o integraciones legacy.
create or replace function public.crear_recepcion(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_usuario text := nullif(btrim(coalesce(p_payload->>'recibidoPor', '')), '');
begin
  return public.crear_recepcion(p_payload, coalesce(v_usuario, 'sistema'));
end;
$$;

revoke all on function public.crear_recepcion(jsonb) from public;
revoke all on function public.crear_recepcion(jsonb) from anon;
revoke all on function public.crear_recepcion(jsonb) from authenticated;
grant execute on function public.crear_recepcion(jsonb) to service_role;
