-- ==========================================================================
-- Mapa de Bodega — cantidad de celdas manual también en patios normales.
--
-- 2026_bodega_zonas_contenedores.sql agregó `racks` pero solo para
-- kind='contenedor' (la constraint lo exigía NULL para cualquier otro
-- kind). En uso real, un patio normal (kind='material') también necesita
-- poder fijar su propia cantidad de celdas — hoy zoneCells() la adivina
-- por la forma (2 a 6, lib/warehouseZones.js bestGrid) y no hay forma de
-- pedir, por ejemplo, 10 celdas en un patio angosto y largo.
--
-- Se relaja la constraint: un patio (`material`) puede tener `racks` seteado
-- (opcional — si es NULL, sigue cayendo en la grilla automática de siempre)
-- pero NUNCA `parent_zone_key` (eso sigue siendo exclusivo de contenedor).
-- ==========================================================================

alter table public.bodega_zonas
  drop constraint if exists bodega_zonas_contenedor_check;

alter table public.bodega_zonas
  add constraint bodega_zonas_contenedor_check
  check (
    (kind = 'contenedor' and racks > 0 and parent_zone_key is not null)
    or (kind = 'material' and parent_zone_key is null and (racks is null or racks > 0))
    or (kind not in ('contenedor', 'material') and racks is null and parent_zone_key is null)
  );

comment on column public.bodega_zonas.racks is
  'Cantidad exacta de celdas/racks, puesta a mano. En kind=contenedor es obligatoria; en kind=material es opcional (NULL = grilla automática por forma, como antes). zoneCells() la usa tal cual, sin adivinar, cuando está presente.';
