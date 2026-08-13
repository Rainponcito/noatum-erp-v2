-- ============================================================================
-- Recepciones: consolidación de crear_recepcion (SUPERSEDE conflicto real)
--
-- CONTEXTO DEL PROBLEMA QUE ESTO CORRIGE:
-- Dos migraciones distintas (2026_recepciones_idempotencia_usuario_sesion.sql
-- y 2026_recepciones_detalle_unidades_individuales.sql) redefinen la MISMA
-- función `crear_recepcion(jsonb, text)` con cuerpos diferentes: la primera
-- no sabe nada de TAG/Item Code por unidad individual, la segunda sí. Como
-- ninguna de las dos declara un orden de aplicación entre sí y sus nombres
-- de archivo no tienen prefijo numérico, aplicarlas en orden alfabético
-- (que es el orden natural al recorrer la carpeta) deja viva la versión
-- VIEJA (sin detalle por unidad) — un `create or replace function` no avisa
-- que está pisando una versión más nueva. Esto podía perder en silencio
-- todo el trabajo de trazabilidad por unidad (TAG/Item Code distintos para
-- las 20 canaletas, etc.).
--
-- ESTE ARCHIVO es la única fuente de verdad desde ahora: aplicarlo DESPUÉS
-- de los dos anteriores dejando (o directamente en vez de ellos, en un
-- proyecto nuevo) dejando siempre esta versión como la vigente. Es
-- 100% idempotente — se puede correr varias veces sin romper nada — y NO
-- depende de que 2026_preparar_secuencias_ntm_movimientos.sql se haya
-- corrido antes: crea sus propias secuencias con IF NOT EXISTS.
--
-- QUÉ CAMBIA respecto a las dos versiones anteriores:
--   1) Numeración de codigoNoatum/movimiento por SECUENCIA real
--      (nextval, atómica por diseño) en vez de escanear MAX()+1 protegido
--      por un advisory lock. Ya no hace falta el lock: una secuencia de
--      Postgres es segura ante llamadas concurrentes por definición.
--   2) Detalle por unidad individual (TAG/Item Code/descripción propios)
--      SIEMPRE presente — ya no es una corrección aparte que se pueda
--      perder según el orden de aplicación.
--   3) Nueva validación server-side: una unidad individual sin TAG NI
--      Item Code ahora es un error de validación (antes solo se validaba
--      en el formulario — el mismo tipo de brecha "nunca confiar en el
--      formulario" que se vino corrigiendo en el resto de la app).
--   4) La verificación de idempotencia (client_request_id) ahora maneja
--      también la carrera de dos solicitudes SIMULTÁNEAS con la misma
--      clave: si el índice único rechaza el insert por 23505, se
--      relee y devuelve la recepción que ganó la carrera en vez de
--      propagar el error crudo.
-- ============================================================================

alter table public.recepciones
  add column if not exists client_request_id text;

create unique index if not exists uq_recepciones_client_request_id
  on public.recepciones (client_request_id);

create sequence if not exists public.recepcion_numero_seq start 1;
create sequence if not exists public.codigo_noatum_numero_seq start 1;
create sequence if not exists public.movimiento_numero_seq start 1;

-- Siembra de las 2 secuencias de numeración de materiales/movimientos,
-- solo si todavía no se sembraron (setval ya corrido por
-- 2026_preparar_secuencias_ntm_movimientos.sql, o por esta misma migración
-- en un proyecto donde esa nunca se aplicó). is_called=false en la
-- comparación cubre el caso "secuencia recién creada, todavía en 1".
do $$
declare
  v_max_noatum bigint;
  v_max_mov bigint;
  v_seq_actual bigint;
begin
  select last_value into v_seq_actual from public.codigo_noatum_numero_seq;
  if v_seq_actual <= 1 then
    select coalesce(max((regexp_match("codigoNoatum", '^NTM-(\d{6})$'))[1]::bigint), 0)
      into v_max_noatum
    from public.items where "codigoNoatum" ~ '^NTM-\d{6}$';
    if v_max_noatum > 0 then
      perform setval('public.codigo_noatum_numero_seq', v_max_noatum, true);
    end if;
  end if;

  select last_value into v_seq_actual from public.movimiento_numero_seq;
  if v_seq_actual <= 1 then
    select coalesce(max((regexp_match(id, '^MV-(\d+)$'))[1]::bigint), 0)
      into v_max_mov
    from public.movimientos where id ~ '^MV-\d+$';
    if v_max_mov > 0 then
      perform setval('public.movimiento_numero_seq', v_max_mov, true);
    end if;
  end if;
end $$;

create or replace function public.siguiente_codigo_noatum()
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  return 'NTM-' || lpad(nextval('public.codigo_noatum_numero_seq')::text, 6, '0');
end;
$$;

create or replace function public.siguiente_id_movimiento()
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  n_text text := nextval('public.movimiento_numero_seq')::text;
begin
  if length(n_text) < 4 then
    n_text := lpad(n_text, 4, '0');
  end if;
  return 'MV-' || n_text;
end;
$$;

revoke all on function public.siguiente_codigo_noatum() from public, anon, authenticated;
grant execute on function public.siguiente_codigo_noatum() to service_role;
revoke all on function public.siguiente_id_movimiento() from public, anon, authenticated;
grant execute on function public.siguiente_id_movimiento() to service_role;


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
  v_unidades jsonb;
  v_unidad jsonb;
  v_recepcion public.recepciones%rowtype;
  v_codigo_recepcion text;
  v_next_rec integer;
  v_now timestamptz := now();
  -- `now()` es un instante UTC — sin convertir a la zona horaria de la
  -- bodega antes de extraer la hora, `to_char` la formatea en UTC (el
  -- timezone de sesión de Supabase), quedando 3-4 horas adelantada
  -- respecto a la hora real en Chile.
  v_hora text := to_char(v_now at time zone 'America/Santiago', 'HH24:MI:SS');
  v_linea_id uuid;
  v_tipo_control text;
  v_cantidad integer;
  v_unidad_idx integer;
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
  v_descripcion_item text;
  v_tag_item text;
  v_item_code_item text;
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

  -- Rellena huecos (reusa el número libre más bajo) en vez de nextval()
  -- — mismo criterio que siguiente_codigo_noatum/siguiente_id_movimiento,
  -- ver 2026_numeracion_reutiliza_huecos.sql. Acá el advisory lock SÍ
  -- protege del todo contra colisiones: toda esta función corre en una
  -- única transacción, así que el lock sigue tomado hasta el insert de
  -- más abajo, a diferencia de las funciones standalone donde el
  -- backend las llama en un paso separado del insert.
  perform pg_advisory_xact_lock(hashtext('siguiente_codigo_recepcion'));
  select coalesce(min(n), 1) into v_next_rec
  from generate_series(1, (
    select coalesce(max(regexp_replace(codigo, '^REC-', '')::integer), 0)
    from public.recepciones
    where codigo ~ '^REC-\d+$'
  ) + 1) as n
  where n not in (
    select regexp_replace(codigo, '^REC-', '')::integer
    from public.recepciones
    where codigo ~ '^REC-\d+$'
  );
  v_codigo_recepcion := 'REC-' || lpad(v_next_rec::text, 6, '0');

  begin
    insert into public.recepciones (codigo, guia, "ordenCompra", proveedor, fecha, proyecto, "recibidoPor", observaciones, client_request_id)
    values (v_codigo_recepcion, v_guia, v_orden_compra, v_proveedor_header, v_fecha, v_proyecto, v_recibido_por, v_observaciones, v_client_request_id)
    returning * into v_recepcion;
  exception when unique_violation then
    -- Dos solicitudes con el mismo client_request_id llegaron a la vez y
    -- esta perdió la carrera contra el índice único — no es un error real,
    -- se devuelve el resultado de la que sí alcanzó a crearse.
    select * into v_recepcion from public.recepciones where client_request_id = v_client_request_id;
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
  end;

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
    v_unidades := coalesce(v_linea->'unidades', '[]'::jsonb);

    -- Validación server-side (antes solo existía en NuevaRecepcionModal.jsx):
    -- una línea individual necesita, para cada unidad declarada, al menos
    -- TAG o Item Code propio — si no, se pierde la trazabilidad que es el
    -- único motivo de elegir "individual" en vez de "cantidad".
    if v_tipo_control = 'individual' then
      for v_unidad_idx in 0..(v_cantidad - 1) loop
        v_unidad := coalesce(v_unidades -> v_unidad_idx, '{}'::jsonb);
        if coalesce(btrim(v_unidad->>'tag'), btrim(coalesce(v_linea->>'tag',''))) = ''
           and coalesce(btrim(v_unidad->>'itemCode'), btrim(coalesce(v_linea->>'itemCode',''))) = '' then
          raise exception 'VALIDATION_FAILED: la unidad % de "%" necesita TAG o Item Code', v_unidad_idx + 1, v_linea->>'descripcion';
        end if;
      end loop;
    end if;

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
      v_unidad := case
        when v_tipo_control = 'individual' then coalesce(v_unidades -> (v_unidad_idx - 1), '{}'::jsonb)
        else '{}'::jsonb
      end;
      v_descripcion_item := upper(btrim(coalesce(nullif(v_unidad->>'descripcion', ''), v_linea->>'descripcion')));
      v_tag_item := upper(btrim(coalesce(nullif(v_unidad->>'tag', ''), v_linea->>'tag', '')));
      v_item_code_item := upper(btrim(coalesce(nullif(v_unidad->>'itemCode', ''), v_linea->>'itemCode', '')));

      v_codigo_noatum := public.siguiente_codigo_noatum();

      insert into public.items (
        "codigoNoatum", descripcion, proveedor, tag, "itemCode", unidad, ubicacion, custodia, estado,
        "tipoResguardo", frecuencia, guia, "ordenCompra", observaciones,
        linea_recepcion_id, "recepcionCodigo", "tipoControl", "unidadNum", "unidadTotal",
        "clasificacionPreservacion"
      ) values (
        v_codigo_noatum, v_descripcion_item, v_proveedor_linea,
        v_tag_item, v_item_code_item,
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

      v_mov_id := public.siguiente_id_movimiento();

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

revoke all on function public.crear_recepcion(jsonb, text) from public, anon, authenticated;
grant execute on function public.crear_recepcion(jsonb, text) to service_role;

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

revoke all on function public.crear_recepcion(jsonb) from public, anon, authenticated;
grant execute on function public.crear_recepcion(jsonb) to service_role;

/*
  Consultas de verificación (ejecutar después de aplicar este archivo):

  select proname, prosecdef from pg_proc where proname in
    ('crear_recepcion','siguiente_codigo_noatum','siguiente_id_movimiento');
    -- prosecdef debe ser 'f' (INVOKER) en las 3

  select nextval('codigo_noatum_numero_seq');
    -- debe dar un número mayor que cualquier NTM-XXXXXX ya existente, sin
    -- colisionar

  select has_function_privilege('anon', 'public.crear_recepcion(jsonb,text)', 'execute'); -- false
  select has_function_privilege('service_role', 'public.crear_recepcion(jsonb,text)', 'execute'); -- true
*/
