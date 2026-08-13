-- Ubicación donde quedó el material tras el chequeo (ej. "Bodega A",
-- "Patio 2") — mismo criterio que el resto de los datos de chequeo: la
-- llena quien revisa la guía, no quien la subió.
alter table public.guias_despacho
  add column if not exists ubicacion text;
