/*
  Sincronizacion en tiempo real - Fase 1 (Stock y Movimientos).

  Habilita Supabase Realtime (Postgres Changes) para items y movimientos.
  Esta app no usa Supabase Auth (login propio con cookie + tabla
  usuarios, ver lib/auth/requireRole.js) y las tablas tienen RLS activado
  SIN ninguna politica -- hoy ninguna conexion desde el navegador (rol
  anon) puede leer nada, y Realtime funciona con las mismas politicas
  RLS que el resto de la base.

  La solucion (ver lib/auth/realtimeJwt.js y /api/auth/realtime-token):
  el backend firma su propio JWT compatible con Supabase DESPUES de
  validar la sesion propia y releer el rol real desde `usuarios` --
  nunca a partir de nada que mande el cliente. Las politicas de abajo
  aceptan ese JWT con rol Postgres "authenticated" y ademas exigen que el
  rol propio del ERP (app_metadata.app_role) sea admin u operador --
  exactamente los mismos roles que ya pueden ver Stock/Dashboard en el
  resto de la app (ver MODULE_ACCESS en lib/permissions.js). Preservacion
  NO tiene acceso a estos modulos hoy, asi que tampoco lo tiene aca --
  daria un permiso nuevo por Realtime que la app nunca le dio.

  NO se aplica sola: ejecutar manualmente en Supabase (SQL Editor).
*/

drop policy if exists "realtime_select_items" on public.items;
create policy "realtime_select_items"
  on public.items for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

drop policy if exists "realtime_select_movimientos" on public.movimientos;
create policy "realtime_select_movimientos"
  on public.movimientos for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

-- Agrega las tablas a la publicacion de Realtime solo si todavia no
-- estan (ALTER PUBLICATION ... ADD TABLE falla si se corre dos veces).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items'
  ) then
    alter publication supabase_realtime add table public.items;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'movimientos'
  ) then
    alter publication supabase_realtime add table public.movimientos;
  end if;
end $$;

-- Sin esto, un DELETE llega a Postgres Changes con la fila vieja recortada
-- a solo su clave primaria (comportamiento por defecto de replicacion) --
-- Supabase Realtime no puede evaluar si esa fila le corresponde a cada
-- suscriptor filtrado por RLS y simplemente descarta el evento para
-- cualquier rol que no sea superusuario. Con REPLICA IDENTITY FULL, la
-- fila completa viaja en el evento y el DELETE llega igual que INSERT/UPDATE.
alter table public.items replica identity full;
alter table public.movimientos replica identity full;

/*
  Consultas de verificacion (ejecutar despues de aplicar este archivo):

  select policyname, tablename from pg_policies where tablename in ('items','movimientos');
  -- debe listar realtime_select_items y realtime_select_movimientos

  select tablename from pg_publication_tables where pubname = 'supabase_realtime';
  -- debe incluir items y movimientos

  select relname, relreplident from pg_class where relname in ('items','movimientos');
  -- relreplident debe ser 'f' (FULL) en las dos
*/
