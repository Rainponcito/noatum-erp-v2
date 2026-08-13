-- ==========================================================================
-- Mapa de Bodega — polígonos GPS reales por patio ("trazar caminando").
--
-- CONTEXTO: la calibración por 3-4 puntos de referencia (ver
-- 2026_mapa_bodega.sql, lib/geo/affineTransform.js) exige puntos bien
-- separados y no colineales para poder ajustar una transformación
-- GPS→plano — en la práctica, si el predio no tiene esquinas accesibles
-- así de repartidas (o el GPS rebota cerca de estructuras metálicas), esa
-- calibración nunca cierra por más intentos que se hagan.
--
-- Esta migración agrega un camino alternativo, más confiable: un admin
-- camina el borde real de un patio con el GPS activo y la app guarda esa
-- caminata como el polígono real de ese patio (en lat/lng, no en
-- coordenadas del plano). Para saber "en qué patio estoy" ya no hace
-- falta ninguna transformación: se compara el punto GPS directo contra
-- estos polígonos (ver resolveZoneFromGpsPolygons en
-- lib/geo/affineTransform.js). El plano dibujado (WAREHOUSE_ZONES) sigue
-- existiendo tal cual para el dibujo visual del mapa; esto solo reemplaza
-- CÓMO se decide en qué patio está alguien.
-- ==========================================================================

create table if not exists public.bodega_zona_poligonos (
  id            uuid primary key default gen_random_uuid(),
  zone_key      text not null unique,
  puntos        jsonb not null, -- [{lat, lng, accuracy}, ...] en orden de caminata
  capturado_por text,
  capturado_at  timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.bodega_zona_poligonos enable row level security;

drop policy if exists "realtime_select_bodega_zona_poligonos" on public.bodega_zona_poligonos;
create policy "realtime_select_bodega_zona_poligonos"
  on public.bodega_zona_poligonos for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bodega_zona_poligonos'
  ) then
    alter publication supabase_realtime add table public.bodega_zona_poligonos;
  end if;
end $$;

/*
  Verificación (ejecutar después de aplicar este archivo):

  select zone_key, jsonb_array_length(puntos) as n_puntos, capturado_por, capturado_at
  from bodega_zona_poligonos order by zone_key;

  select policyname, tablename from pg_policies where tablename = 'bodega_zona_poligonos';

  select tablename from pg_publication_tables where pubname = 'supabase_realtime'
  and tablename = 'bodega_zona_poligonos';
*/
