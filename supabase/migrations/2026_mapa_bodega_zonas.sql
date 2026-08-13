-- ==========================================================================
-- Mapa de Bodega — CRUD completo de patios/zonas (crear, borrar,
-- renombrar, redibujar) desde la propia app, admin-only.
--
-- Reemplaza a 2026_mapa_bodega_plano_override.sql: esa migración solo
-- guardaba un override de FORMA por patio existente (bodega_zona_plano).
-- Acá el patio pasó a pedir también poder crear patios nuevos y borrar o
-- renombrar cualquiera, incluidos los originales — eso significa que la
-- identidad del patio (su `zone_key`) ya no puede seguir siendo fija
-- (viene de WAREHOUSE_ZONES en el código), tiene que vivir en la base.
--
-- `bodega_zonas` pasa a ser la fuente de verdad EN VIVO de qué patios
-- existen y su forma — lib/warehouseZones.js (WAREHOUSE_ZONES) sigue
-- existiendo como semilla inicial (la seed de más abajo) y como
-- respaldo si esta tabla está vacía (ver comentario en ese archivo),
-- pero deja de ser lo que se edita para corregir un patio.
-- ==========================================================================

create table if not exists public.bodega_zonas (
  id          uuid primary key default gen_random_uuid(),
  zone_key    text not null unique,
  label       text not null,
  descripcion text,
  group_key   text not null default 'OTRO',
  kind        text not null default 'material' check (kind in ('material', 'no-material', 'building')),
  puntos      text not null,
  creado_por  text,
  editado_por text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.bodega_zonas enable row level security;

drop policy if exists "realtime_select_bodega_zonas" on public.bodega_zonas;
create policy "realtime_select_bodega_zonas"
  on public.bodega_zonas for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bodega_zonas'
  ) then
    alter publication supabase_realtime add table public.bodega_zonas;
  end if;
end $$;

-- Semilla: los patios/áreas que ya existían hardcodeados en
-- WAREHOUSE_ZONES al momento de esta migración (no incluye los
-- `landmark` — esos siguen siendo solo del código, esta tabla no los
-- toca). `on conflict do nothing` para que correr esto de nuevo (o
-- después de que un admin ya haya editado algo) no pise cambios reales.
insert into public.bodega_zonas (zone_key, label, descripcion, group_key, kind, puntos)
values
  ('P4C', 'P4C', 'Patio 4 — fila C', 'P4', 'material', '935,600 1195,570 1195,770 935,770'),
  ('P4B', 'P4B', 'Patio 4 — fila B', 'P4', 'material', '935,430 1020,410 1020,595 935,600'),
  ('P4A', 'P4A', 'Patio 4 — fila A', 'P4', 'material', '1030,400 1375,340 1375,565 1030,560'),
  ('P5', 'P5', 'Patio 5', 'P5', 'material', '1300,60 1430,40 1430,320 1300,335'),
  ('P3-A', 'P3-A', 'Patio 3 — fila A', 'P3', 'material', '40,572 357,572 357,718 40,718'),
  ('P2-A', 'P2-A', 'Precast', 'P2', 'material', '365,572 483,572 483,718 365,718'),
  ('P2-B', 'P2-B', 'Precast', 'P2', 'material', '578,572 708,572 708,718 578,718'),
  ('P2-C', 'P2-C', 'Precast', 'P2', 'material', '715,572 895,572 895,718 715,718'),
  ('P2-D', 'P2-D', 'Spool', 'P2', 'material', '715,718 895,718 895,762 715,762'),
  ('P1-C', 'P1-C', 'Contenedores para suministros Bosch', 'P1', 'material', '715,762 895,762 895,1235 715,1235'),
  ('P3-B', 'P3-B', 'Patio 3 — fila B', 'P3', 'material', '40,785 165,785 165,1090 40,1090'),
  ('P3-C', 'P3-C', 'Patio 3 — fila C', 'P3', 'material', '172,785 292,785 292,1090 172,1090'),
  ('P1-B', 'P1-B', 'Material eléctrico / mecánico', 'P1', 'material', '362,780 483,780 483,905 362,905'),
  ('P1-E', 'P1-E', 'Suministros Servin / Spool Enerxon', 'P1', 'material', '525,780 708,780 708,1075 525,1075'),
  ('P1-A', 'P1-A', 'Material Noatum', 'P1', 'material', '362,955 483,955 483,1090 362,1090'),
  ('P1-D', 'P1-D', 'Material Bosch', 'P1', 'material', '605,1250 718,1250 718,1583 605,1583'),
  ('GASCO', 'GASCO', 'Área Gasco', 'OTRO', 'no-material', '15,1195 262,1195 262,1425 15,1425'),
  ('SYNCORE', 'SYNCORE', 'Área Syncore', 'OTRO', 'no-material', '715,1250 903,1250 903,1425 715,1425'),
  ('MANIOBRAS', 'Maniobras / Insumos / Preservación', 'Edificio Maniobras, Insumos y Preservación', 'OTRO', 'building', '385,1170 558,1170 558,1250 385,1250')
on conflict (zone_key) do nothing;

-- Renombrar un patio es más que un UPDATE de una fila: hay que arrastrar
-- ese `zone_key` a todos lados donde queda guardado como texto plano
-- (ubicación de materiales, catálogo de ubicaciones, patios trazados por
-- GPS) para que nada quede apuntando a una clave que dejó de existir.
-- Se hace atómico en una sola función en vez de varios UPDATE
-- separados desde la API, para que no pueda quedar a mitad de camino
-- si algo falla en el medio.
create or replace function public.rename_zona(p_old_key text, p_new_key text)
returns void
language plpgsql
as $$
begin
  update public.items
  set ubicacion = p_new_key || substring(ubicacion from length(p_old_key) + 1)
  where ubicacion = p_old_key or ubicacion like p_old_key || '-%';

  update public.catalogos
  set valor = p_new_key
  where categoria = 'ubicaciones' and valor = p_old_key;

  update public.bodega_zona_poligonos
  set zone_key = p_new_key
  where zone_key = p_old_key;

  update public.bodega_zonas
  set zone_key = p_new_key, updated_at = now()
  where zone_key = p_old_key;
end;
$$;

revoke all on function public.rename_zona(text, text) from public, anon, authenticated;
grant execute on function public.rename_zona(text, text) to service_role;

-- La forma vieja de ajustar el plano (solo override de puntos sobre un
-- patio fijo por código) queda obsoleta frente a bodega_zonas, que ahora
-- cubre lo mismo y más. En la práctica esta tabla nunca llegó a
-- guardar nada real (el guardado fallaba porque esta migración todavía
-- no se había corrido), así que no hay datos que migrar.
drop table if exists public.bodega_zona_plano;

/*
  Verificación (ejecutar después de aplicar este archivo):

  select zone_key, kind, group_key, editado_por, updated_at from bodega_zonas order by zone_key;

  select policyname, tablename from pg_policies where tablename = 'bodega_zonas';

  select tablename from pg_publication_tables where pubname = 'supabase_realtime'
  and tablename = 'bodega_zonas';

  select proname from pg_proc where proname = 'rename_zona';
*/
