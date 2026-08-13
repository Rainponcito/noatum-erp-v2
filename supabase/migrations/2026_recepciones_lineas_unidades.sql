-- ==========================================================================
-- Recepciones con líneas múltiples + unidades individualizadas
--
-- Nota: las tablas/columnas de este archivo siguen siendo la base vigente.
-- Solo su función crear_recepcion(jsonb) quedó superada — la versión
-- vigente de crear_recepcion (con usuario autenticado, detalle por unidad
-- e idempotencia) está en
-- 2026_recepciones_crear_recepcion_consolidado.sql, que se aplica después
-- y reemplaza la de acá sin problema (create or replace).
--
-- Migración ADITIVA y NO destructiva (aplicar sobre supabase/schema.sql +
-- migraciones previas ya aplicadas). No borra ni modifica ninguna fila
-- existente: agrega 2 tablas nuevas y 5 columnas nuevas (todas nullable o
-- con default seguro) en `items`. Los 157+ materiales que ya existen
-- quedan exactamente como están, sin recepción asociada — el modelo nuevo
-- aplica solo hacia adelante (decisión confirmada con el usuario).
--
-- QUÉ RESUELVE:
-- Hoy "Recepción" no existe como concepto propio: cada material nuevo se
-- crea de a uno, sin forma de agrupar "todo lo que llegó junto en la
-- misma guía" ni de distinguir un material serializado (una unidad física
-- = un registro trazable, ej. un motor) de un material por cantidad (un
-- saldo numérico, ej. 100 pernos, sin crear una fila por unidad).
--
-- MODELO:
--   recepciones       -- cabecera: 1 código por evento de recepción (guía,
--                         proveedor, fecha compartidos). Código NUEVO e
--                         INDEPENDIENTE del codigoNoatum de cada material
--                         (ese no cambia — ya está impreso en PDFs).
--   recepcion_lineas  -- 1 fila por tipo de material dentro de la
--                         recepción (lo que hoy sería "un material" en el
--                         formulario actual).
--   items             -- SIGUE siendo la unidad trazable, sin cambios en
--                         su relación con movimientos/protocolos/fotos:
--                         - línea "cantidad" (ej. 100 pernos) → 1 fila en
--                           items, cantidad recibida vía 1 movimiento
--                           Entrada, exactamente como hoy.
--                         - línea "individual" (ej. 3 motores) → N filas
--                           independientes en items (cada una con su
--                           propio codigoNoatum, unidadNum/unidadTotal),
--                           cada una con su propio movimiento Entrada de
--                           cantidad 1. computeStock/enrichMovimientosConStock
--                           (lib/helpers.js) NO se tocan: cada unidad ya
--                           es una fila normal de items con su propio
--                           historial.
--
-- NO se aplica sola: ejecutar manualmente en Supabase (SQL Editor).
-- ==========================================================================

create table if not exists public.recepciones (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique,   -- REC-000001, secuencial propio (ver recepcion_numero_seq)
  guia            text,
  "ordenCompra"   text,
  proveedor       text,
  fecha           text not null,          -- ISO yyyy-mm-dd, mismo formato que el resto de la app
  proyecto        text,
  "recibidoPor"   text,
  observaciones   text,
  created_at      timestamptz not null default now()
);
create index if not exists idx_recepciones_guia on public.recepciones (guia);
create index if not exists idx_recepciones_proveedor on public.recepciones (proveedor);
alter table public.recepciones enable row level security;

create table if not exists public.recepcion_lineas (
  id                      uuid primary key default gen_random_uuid(),
  recepcion_id            uuid not null references public.recepciones(id) on delete cascade,
  descripcion             text not null,
  "itemCode"              text,
  tag                     text,
  cantidad                integer not null check (cantidad > 0),
  unidad                  text,
  ubicacion               text,
  custodia                text,
  proveedor               text,
  "tipoControl"           text not null default 'cantidad' check ("tipoControl" in ('individual','cantidad')),
  "tipoResguardo"         text,
  frecuencia              text,
  "requierePreservacion"  boolean,
  estado                  text not null default 'ACTIVA' check (estado in ('ACTIVA','ANULADA')),
  observaciones           text,
  created_at              timestamptz not null default now()
);
create index if not exists idx_recepcion_lineas_recepcion on public.recepcion_lineas (recepcion_id);
alter table public.recepcion_lineas enable row level security;

-- items existentes: 5 columnas nuevas, todas opcionales/con default
-- seguro — no rompen ninguna de las 157+ filas ya existentes (quedan con
-- linea_recepcion_id/recepcionCodigo/unidadNum/unidadTotal en null y
-- tipoControl = 'cantidad', que es exactamente su comportamiento actual).
alter table public.items add column if not exists linea_recepcion_id uuid references public.recepcion_lineas(id) on delete set null;
alter table public.items add column if not exists "recepcionCodigo" text;
alter table public.items add column if not exists "tipoControl" text not null default 'cantidad' check ("tipoControl" in ('individual','cantidad'));
alter table public.items add column if not exists "unidadNum" integer;
alter table public.items add column if not exists "unidadTotal" integer;
create index if not exists idx_items_recepcion_codigo on public.items ("recepcionCodigo");
create index if not exists idx_items_linea_recepcion on public.items (linea_recepcion_id);


-- ---------------------------------------------------------------------
-- Numeración de recepciones: secuencia dedicada (tabla nueva, sin
-- ningún otro escritor compitiendo por el mismo número — a diferencia de
-- codigoNoatum, acá SÍ es seguro usar una secuencia real de Postgres
-- desde el día uno, sin necesidad de "sembrarla" desde ningún máximo
-- existente).
-- ---------------------------------------------------------------------
create sequence if not exists public.recepcion_numero_seq start 1;


-- ---------------------------------------------------------------------
-- RPC atómica de creación (mismo patrón que
-- finalizar_protocolo_preservacion en 2026_sprint_maestro_protocolo_atomicidad.sql):
-- una recepción con N líneas, que a su vez generan M items + M
-- movimientos, se crea entera dentro de UNA función PL/pgSQL — si algo
-- falla a mitad de camino (ej. una línea con datos inválidos), Postgres
-- revierte todo lo insertado hasta ese punto, nunca queda una recepción
-- a medias.
--
-- SECURITY INVOKER (no DEFINER) por la misma razón que la función de
-- finalizar: el único llamador es el backend con la service_role key
-- (ver lib/supabase/server.js), que ya tiene acceso total — no hay
-- ganancia de seguridad en escalar privilegios acá. `search_path` fijo
-- como buena práctica defensiva, EXECUTE restringido a service_role.
--
-- Concurrencia de la numeración: codigoNoatum (items) y el id de
-- movimientos (MV-0001) siguen generándose por escaneo de máximo + 1,
-- igual que en app/api/items/route.js — esa es la MISMA numeración que
-- usa el flujo actual de "Material nuevo" (RecepcionFormModal), y esta
-- función escribe en el mismo espacio de números. Para que dos llamadas
-- CONCURRENTES a esta función nunca generen el mismo codigoNoatum/id de
-- movimiento entre sí, se toma un advisory lock transaccional al
-- principio (se libera solo al terminar la función, sin necesidad de
-- desbloqueo manual). Esto NO elimina la posibilidad de choque con el
-- flujo antiguo de creación de un solo material (que no toma este mismo
-- lock) — es la misma limitación que ya existía antes de esta migración,
-- fuera de alcance de este cambio.
-- ---------------------------------------------------------------------
create or replace function public.crear_recepcion(p_payload jsonb)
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
  v_recibido_por text := btrim(coalesce(p_payload->>'recibidoPor', ''));
  v_observaciones text := btrim(coalesce(p_payload->>'observaciones', ''));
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
    raise exception 'VALIDATION_FAILED: el responsable de la recepción es obligatorio';
  end if;
  if jsonb_array_length(v_lineas) = 0 then
    raise exception 'VALIDATION_FAILED: la recepción debe tener al menos una línea de material';
  end if;

  perform pg_advisory_xact_lock(hashtext('noatum_numeracion_items_movimientos'));

  -- Escaneo único al principio (no uno por unidad creada) — dentro de
  -- esta misma transacción con el advisory lock tomado, es seguro llevar
  -- estos valores como contadores locales en vez de re-consultar el
  -- máximo antes de cada insert.
  select coalesce(max((regexp_match("codigoNoatum", '^NTM-(\d{6})$'))[1]::integer), 0)
    into v_max_noatum
  from public.items where "codigoNoatum" like 'NTM-%';

  select coalesce(max((regexp_match(id, '(\d+)$'))[1]::integer), 0)
    into v_max_mov
  from public.movimientos;

  v_codigo_recepcion := 'REC-' || lpad(nextval('public.recepcion_numero_seq')::text, 6, '0');

  insert into public.recepciones (codigo, guia, "ordenCompra", proveedor, fecha, proyecto, "recibidoPor", observaciones)
  values (v_codigo_recepcion, v_guia, v_orden_compra, v_proveedor_header, v_fecha, v_proyecto, v_recibido_por, v_observaciones)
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

    -- línea "cantidad" → 1 unidad que representa el saldo completo;
    -- línea "individual" → N unidades de 1 cada una.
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
    'items', v_resultado_items
  );
end;
$$;

revoke all on function public.crear_recepcion(jsonb) from public;
revoke all on function public.crear_recepcion(jsonb) from anon;
revoke all on function public.crear_recepcion(jsonb) from authenticated;
grant execute on function public.crear_recepcion(jsonb) to service_role;


-- ---------------------------------------------------------------------
-- Consultas de verificación (ejecutar después de aplicar este archivo)
-- ---------------------------------------------------------------------
-- select column_name from information_schema.columns where table_name = 'items'
--   and column_name in ('linea_recepcion_id','recepcionCodigo','tipoControl','unidadNum','unidadTotal');
--   -- deben existir las 5, y las 157+ filas existentes deben tener
--   -- tipoControl = 'cantidad' y el resto null:
-- select count(*) from public.items where "tipoControl" != 'cantidad' or linea_recepcion_id is not null;
--   -- debe dar 0 antes de crear la primera recepción nueva.
-- select proname, prosecdef from pg_proc where proname = 'crear_recepcion'; -- prosecdef debe ser 'f' (INVOKER)
-- select has_function_privilege('anon', 'public.crear_recepcion(jsonb)', 'execute');         -- debe ser false
-- select has_function_privilege('service_role', 'public.crear_recepcion(jsonb)', 'execute'); -- debe ser true

-- Prueba funcional (no ejecutar en producción sin ganas de borrar el
-- resultado después): crea una recepción de prueba con 2 líneas.
-- select public.crear_recepcion('{
--   "fecha": "2026-07-19", "guia": "TEST-001", "proveedor": "PROVEEDOR TEST",
--   "recibidoPor": "Test QA",
--   "lineas": [
--     {"descripcion": "MOTOR DE PRUEBA", "cantidad": 2, "unidad": "UN", "ubicacion": "BODEGA A", "custodia": "OPERACIONES", "tipoControl": "individual"},
--     {"descripcion": "PERNO DE PRUEBA", "cantidad": 50, "unidad": "UN", "ubicacion": "BODEGA A", "custodia": "OPERACIONES", "tipoControl": "cantidad"}
--   ]
-- }'::jsonb);
-- -- debe devolver 3 items (2 unidades de motor + 1 línea de pernos) y no fallar.


-- ---------------------------------------------------------------------
-- Plan de rollback NO destructivo (no borra ninguna recepción real ya
-- creada; solo revierte la posibilidad de crear nuevas):
-- ---------------------------------------------------------------------
-- revoke all on function public.crear_recepcion(jsonb) from service_role;
-- drop function if exists public.crear_recepcion(jsonb);
-- drop sequence if exists public.recepcion_numero_seq;
-- alter table public.items drop column if exists "unidadTotal";
-- alter table public.items drop column if exists "unidadNum";
-- alter table public.items drop column if exists "tipoControl";
-- alter table public.items drop column if exists "recepcionCodigo";
-- alter table public.items drop column if exists linea_recepcion_id;
-- drop table if exists public.recepcion_lineas;
-- drop table if exists public.recepciones;
