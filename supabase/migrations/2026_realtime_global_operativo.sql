/*
  Sincronizacion en tiempo real - Fase global operativa.

  Amplia Supabase Realtime a los modulos restantes de la pagina: catalogos,
  recepciones, evidencias, validaciones, preservacion y tablas auxiliares de
  protocolo. El frontend escucha estas tablas desde lib/hooks/useRealtimeSync.js
  y refresca las vistas compuestas con debounce.

  NO se aplica sola: ejecutar manualmente en Supabase SQL Editor despues de las
  migraciones base y de las migraciones realtime anteriores.
*/

-- Configuracion transversal visible para todos los roles autenticados del ERP.
drop policy if exists "realtime_select_catalogos" on public.catalogos;
create policy "realtime_select_catalogos"
  on public.catalogos for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador', 'preservacion'));

-- Modulos operativos de bodega: administrador y operador.
drop policy if exists "realtime_select_recepciones" on public.recepciones;
create policy "realtime_select_recepciones"
  on public.recepciones for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

drop policy if exists "realtime_select_recepcion_lineas" on public.recepcion_lineas;
create policy "realtime_select_recepcion_lineas"
  on public.recepcion_lineas for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

drop policy if exists "realtime_select_validaciones" on public.validaciones;
create policy "realtime_select_validaciones"
  on public.validaciones for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

-- Evidencias generales: los tres roles pueden subir/ver evidencia en su area.
drop policy if exists "realtime_select_evidencias" on public.evidencias;
create policy "realtime_select_evidencias"
  on public.evidencias for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador', 'preservacion'));

-- Preservacion: administrador y preservacion.
drop policy if exists "realtime_select_ejecuciones" on public.ejecuciones;
create policy "realtime_select_ejecuciones"
  on public.ejecuciones for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_instrumentos_catalogo" on public.instrumentos_catalogo;
create policy "realtime_select_instrumentos_catalogo"
  on public.instrumentos_catalogo for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_programas_preservacion" on public.programas_preservacion;
create policy "realtime_select_programas_preservacion"
  on public.programas_preservacion for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_preservaciones" on public.preservaciones;
create policy "realtime_select_preservaciones"
  on public.preservaciones for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_evidencias_preservacion" on public.evidencias_preservacion;
create policy "realtime_select_evidencias_preservacion"
  on public.evidencias_preservacion for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_clasificacion_preservacion_historial" on public.clasificacion_preservacion_historial;
create policy "realtime_select_clasificacion_preservacion_historial"
  on public.clasificacion_preservacion_historial for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

-- Auxiliares de Protocolo Digital que no estaban cubiertas por la fase 2.
drop policy if exists "realtime_select_protocolo_historial" on public.protocolo_historial;
create policy "realtime_select_protocolo_historial"
  on public.protocolo_historial for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_protocolo_pdfs" on public.protocolo_pdfs;
create policy "realtime_select_protocolo_pdfs"
  on public.protocolo_pdfs for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

drop policy if exists "realtime_select_protocolo_correo_historial" on public.protocolo_correo_historial;
create policy "realtime_select_protocolo_correo_historial"
  on public.protocolo_correo_historial for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'preservacion'));

do $$
declare
  tabla text;
begin
  foreach tabla in array array[
    'catalogos',
    'ejecuciones',
    'evidencias',
    'validaciones',
    'recepciones',
    'recepcion_lineas',
    'instrumentos_catalogo',
    'programas_preservacion',
    'preservaciones',
    'evidencias_preservacion',
    'clasificacion_preservacion_historial',
    'protocolo_historial',
    'protocolo_pdfs',
    'protocolo_correo_historial'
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
  Verificacion:

  select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename;

  select policyname, tablename from pg_policies
  where policyname like 'realtime_select_%'
  order by tablename, policyname;
*/
