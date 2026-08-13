-- ==========================================================================
-- Ampliación del predio: patios nuevos P4A, P4B, P4C y P5 (ver foto aérea
-- de referencia aportada por el cliente). Agrega las 4 ubicaciones al
-- catálogo — el dibujo aproximado en el Mapa de Bodega ya vive en
-- lib/warehouseZones.js (WAREHOUSE_ZONES), no en la base de datos.
--
-- A diferencia de la siembra original de 'ubicaciones' en
-- 2026_mapa_bodega.sql (que borraba todo el catálogo primero), esta
-- migración solo AGREGA — no toca ninguna ubicación existente.
-- ==========================================================================

insert into public.catalogos (categoria, valor)
select 'ubicaciones', v.valor
from (values
  ('P4A'), ('P4B'), ('P4C'), ('P5')
) as v(valor)
where not exists (
  select 1 from public.catalogos c where c.categoria = 'ubicaciones' and c.valor = v.valor
);

/*
  Verificación (ejecutar después de aplicar este archivo):

  select valor from catalogos where categoria = 'ubicaciones' order by valor;
  -- debe incluir P4A, P4B, P4C, P5 además de las ya existentes
*/
