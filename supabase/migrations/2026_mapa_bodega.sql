-- ==========================================================================
-- Mapa de Bodega — Fase 1 (ubicación de materiales) + base de datos para
-- Fase 3 (calibración GPS, se llena recién más adelante).
-- ==========================================================================
--
-- Por qué una tabla nueva y no un tipo más de `movimientos`: computeStock()
-- (lib/helpers.js) trata cualquier `movimientos.tipo` que no sea 'Entrada'
-- como una salida de stock. Un cambio de ubicación no mueve cantidad, así
-- que mezclarlo con `movimientos` corrompería el cálculo de stock de todos
-- los materiales que se reubiquen. Se modela como tabla propia, mismo
-- criterio que `guias_despacho` (ver 2026_guias_despacho_chequeo.sql).
--
-- ---------------------------------------------------------------------
-- 1. Historial de cambios de ubicación
-- ---------------------------------------------------------------------
create table if not exists public.cambios_ubicacion (
  id                 uuid primary key default gen_random_uuid(),
  item_id            uuid references public.items(id) on delete set null,
  -- Denormalizado a propósito (mismo criterio que
  -- ejecuciones."descripcionOriginal"/"tagOriginal"): si el material se
  -- borra después, el historial sigue siendo legible en vez de mostrar
  -- una fila huérfana sin ningún dato reconocible.
  item_codigo_noatum text not null,
  ubicacion_anterior text,
  ubicacion_nueva    text not null,
  usuario            text not null,
  origen             text not null default 'manual' check (origen in ('manual', 'masivo')),
  observaciones      text,
  created_at         timestamptz not null default now()
);

create index if not exists idx_cambios_ubicacion_item on public.cambios_ubicacion (item_id);
create index if not exists idx_cambios_ubicacion_fecha on public.cambios_ubicacion (created_at desc);
alter table public.cambios_ubicacion enable row level security;

-- ---------------------------------------------------------------------
-- 2. Puntos de referencia GPS (Fase 3 — "personas en el mapa"). Se crea
-- ahora junto con el resto para no tocar SQL dos veces, pero queda sin
-- usar hasta que la app tenga la calibración en vivo. Las filas
-- (label/map_x/map_y) son fijas, sembradas más abajo — un admin solo
-- completa lat/lng parándose físicamente en cada punto ("Marcar aquí").
-- ---------------------------------------------------------------------
create table if not exists public.bodega_gps_referencias (
  id          uuid primary key default gen_random_uuid(),
  label       text not null,
  map_x       double precision not null,
  map_y       double precision not null,
  lat         double precision,
  lng         double precision,
  accuracy_m  double precision,
  captured_by text,
  captured_at timestamptz,
  created_at  timestamptz not null default now()
);

alter table public.bodega_gps_referencias enable row level security;

insert into public.bodega_gps_referencias (label, map_x, map_y)
select v.label, v.map_x, v.map_y
from (values
  ('Esquina noroeste (P3-A)', 40::double precision, 572::double precision),
  ('Esquina noreste (P2-C)', 895::double precision, 572::double precision),
  ('Esquina suroeste (Gasco)', 15::double precision, 1425::double precision),
  ('Esquina sureste (Syncore)', 903::double precision, 1425::double precision)
) as v(label, map_x, map_y)
where not exists (
  select 1 from public.bodega_gps_referencias r where r.label = v.label
);

-- ---------------------------------------------------------------------
-- 3. Catálogo de ubicaciones — reemplaza los valores genéricos de
-- ejemplo por las zonas reales del letrero de la bodega. Los valores
-- de `items.ubicacion` ya existentes NO se tocan (no hay forma de saber
-- dónde está físicamente cada material hoy); se corrigen manualmente vía
-- el nuevo flujo de "Mapa de Bodega" a medida que se ubiquen.
-- ---------------------------------------------------------------------
delete from public.catalogos where categoria = 'ubicaciones';

insert into public.catalogos (categoria, valor)
select 'ubicaciones', v.valor
from (values
  ('P1-A'), ('P1-B'), ('P1-C'), ('P1-D'), ('P1-E'),
  ('P2-A'), ('P2-B'), ('P2-C'), ('P2-D'),
  ('P3-A'), ('P3-B'), ('P3-C')
) as v(valor)
where not exists (
  select 1 from public.catalogos c where c.categoria = 'ubicaciones' and c.valor = v.valor
);

-- ---------------------------------------------------------------------
-- 4. Realtime (Postgres Changes) — mismo patrón "bring your own auth"
-- que el resto de la app. Solo Admin/Operador (mismo nivel que
-- despachos/stock/guias-despacho).
-- ---------------------------------------------------------------------
drop policy if exists "realtime_select_cambios_ubicacion" on public.cambios_ubicacion;
create policy "realtime_select_cambios_ubicacion"
  on public.cambios_ubicacion for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

drop policy if exists "realtime_select_bodega_gps_referencias" on public.bodega_gps_referencias;
create policy "realtime_select_bodega_gps_referencias"
  on public.bodega_gps_referencias for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

do $$
declare
  tabla text;
begin
  foreach tabla in array array['cambios_ubicacion', 'bodega_gps_referencias']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tabla
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tabla);
    end if;
  end loop;
end $$;

/*
  Verificación (ejecutar después de aplicar este archivo):

  select valor from catalogos where categoria = 'ubicaciones' order by valor;
  -- debe listar P1-A..P1-E, P2-A..P2-D, P3-A..P3-C (12 filas)

  select label, map_x, map_y, lat, lng from bodega_gps_referencias;
  -- debe listar 4 filas con lat/lng en null hasta la calibración (Fase 3)

  select policyname, tablename from pg_policies
  where tablename in ('cambios_ubicacion', 'bodega_gps_referencias');

  select tablename from pg_publication_tables where pubname = 'supabase_realtime'
  and tablename in ('cambios_ubicacion', 'bodega_gps_referencias');
*/
