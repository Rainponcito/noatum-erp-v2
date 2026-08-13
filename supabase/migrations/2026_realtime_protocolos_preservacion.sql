/*
  Sincronizacion en tiempo real - Fase 2 (Protocolos de Preservacion).

  Habilita Supabase Realtime (Postgres Changes) para las tablas del
  Protocolo Digital: protocolos_preservacion (cabecera), y sus tablas
  hijas protocolo_instrumentos, protocolo_actividades,
  protocolo_evidencias y protocolo_aprobaciones (firmas). Reemplaza el
  sondeo fijo de 6 segundos que tenia ProtocoloDigitalModal.jsx por
  eventos reales -- ver lib/hooks/useProtocoloRealtime.js.

  Mismo patron "bring your own auth" que
  2026_realtime_stock_movimientos.sql (ver ese archivo y
  lib/auth/realtimeJwt.js / /api/auth/realtime-token para el detalle de
  como se firma el JWT). La diferencia importante aca es el rol
  permitido: los protocolos de preservacion son visibles para
  PROTOCOLO_ROLES = ['admin', 'preservacion'] (ver lib/permissions.js)
  -- OPERADOR NO tiene acceso a ningun endpoint de protocolos hoy, asi
  que tampoco debe poder recibir estos cambios por Realtime.

  NO se aplica sola: ejecutar manualmente en Supabase (SQL Editor),
  DESPUES de 2026_sprint_maestro_protocolo_digital.sql.
*/

drop policy if exists "realtime_select_protocolos_preservacion" on public.protocolos_preservacion;
create policy "realtime_select_protocolos_preservacion"
  on public.protocolos_preservacion for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_protocolo_instrumentos" on public.protocolo_instrumentos;
create policy "realtime_select_protocolo_instrumentos"
  on public.protocolo_instrumentos for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_protocolo_actividades" on public.protocolo_actividades;
create policy "realtime_select_protocolo_actividades"
  on public.protocolo_actividades for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_protocolo_evidencias" on public.protocolo_evidencias;
create policy "realtime_select_protocolo_evidencias"
  on public.protocolo_evidencias for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_protocolo_aprobaciones" on public.protocolo_aprobaciones;
create policy "realtime_select_protocolo_aprobaciones"
  on public.protocolo_aprobaciones for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

-- Agrega las tablas a la publicacion de Realtime solo si todavia no
-- estan (ALTER PUBLICATION ... ADD TABLE falla si se corre dos veces).
do $$
declare
  tabla text;
begin
  foreach tabla in array array[
    'protocolos_preservacion',
    'protocolo_instrumentos',
    'protocolo_actividades',
    'protocolo_evidencias',
    'protocolo_aprobaciones'
  ]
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
  Consultas de verificacion (ejecutar despues de aplicar este archivo):

  select policyname, tablename from pg_policies
  where tablename in ('protocolos_preservacion','protocolo_instrumentos','protocolo_actividades','protocolo_evidencias','protocolo_aprobaciones');
  -- debe listar las 5 politicas realtime_select_*

  select tablename from pg_publication_tables where pubname = 'supabase_realtime';
  -- debe incluir las 5 tablas de protocolos ademas de items/movimientos
*/
