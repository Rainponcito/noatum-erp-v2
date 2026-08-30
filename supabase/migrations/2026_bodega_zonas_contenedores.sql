-- ==========================================================================
-- Mapa de Bodega — contenedores con racks dentro de un patio.
--
-- Hasta ahora bodega_zonas (2026_mapa_bodega_zonas.sql) solo modelaba
-- patios de primer nivel, subdivididos en una grilla automática de 2 a 6
-- celdas (lib/warehouseZones.js, zoneCells/bestGrid). Algunos patios en la
-- vida real son contenedores con una cantidad EXACTA de racks adentro (ej.
-- P1-C, "Contenedores para suministros Bosch") — eso no entra en una grilla
-- adivinada por forma.
--
-- Un contenedor es una fila más de bodega_zonas (mismo mecanismo de
-- crear/mover/borrar que ya existe para patios), con:
--   - kind = 'contenedor'
--   - racks: cantidad exacta de racks (zoneCells la usa tal cual, sin adivinar)
--   - parent_zone_key: a qué patio pertenece
--
-- La ubicación de un material en un rack sigue el mismo formato de siempre
-- ("<zone_key>-<numero>", ver parseUbicacion) — un contenedor es un
-- zone_key más en la lista de zonas válidas, nada nuevo que parsear.
-- ==========================================================================

alter table public.bodega_zonas
  drop constraint if exists bodega_zonas_kind_check;

alter table public.bodega_zonas
  add constraint bodega_zonas_kind_check
  check (kind in ('material', 'no-material', 'building', 'contenedor'));

alter table public.bodega_zonas
  add column if not exists racks integer,
  add column if not exists parent_zone_key text references public.bodega_zonas(zone_key) on delete cascade;

-- un contenedor SIEMPRE tiene racks (>0) y padre; cualquier otro kind, nunca
alter table public.bodega_zonas
  drop constraint if exists bodega_zonas_contenedor_check;

alter table public.bodega_zonas
  add constraint bodega_zonas_contenedor_check
  check (
    (kind = 'contenedor' and racks > 0 and parent_zone_key is not null)
    or (kind <> 'contenedor' and racks is null and parent_zone_key is null)
  );

comment on column public.bodega_zonas.racks is
  'Cantidad exacta de racks (solo kind=contenedor) — zoneCells() la usa tal cual, no adivina una grilla por forma como con los patios normales.';
comment on column public.bodega_zonas.parent_zone_key is
  'Patio al que pertenece este contenedor (solo kind=contenedor). on delete cascade: borrar el patio borra sus contenedores.';

/*
  Verificación (ejecutar después de aplicar este archivo):

  select column_name, data_type from information_schema.columns
  where table_name = 'bodega_zonas' and column_name in ('racks', 'parent_zone_key');

  select conname from pg_constraint where conrelid = 'public.bodega_zonas'::regclass;
*/
