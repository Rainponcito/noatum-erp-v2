/*
  Guías a chequear — chequeos masivos: a veces llegan varios materiales
  distintos juntos en el mismo camión/guía (ej. pernos + canaletas +
  tablones). guias_despacho.descripcion/observaciones siguen siendo el
  material principal; esta tabla guarda materiales adicionales que se
  agregan con el "+" en "Detalles de materiales" — mismo patrón que
  2026_guias_despacho_numeros_extra.sql (guia_numeros_extra): tabla hija
  + RLS + realtime.

  Ejecutar manualmente en Supabase (SQL Editor), DESPUÉS de
  2026_guias_despacho_numeros_extra.sql.
*/

create table if not exists public.guia_materiales_extra (
  id            uuid primary key default gen_random_uuid(),
  guia_id       uuid not null references public.guias_despacho(id) on delete cascade,
  descripcion   text,
  observaciones text,
  orden         integer not null default 0,
  created_at    timestamptz not null default now()
);

create index if not exists idx_guia_materiales_extra_guia on public.guia_materiales_extra (guia_id);
alter table public.guia_materiales_extra enable row level security;

drop policy if exists "realtime_select_guia_materiales_extra" on public.guia_materiales_extra;
create policy "realtime_select_guia_materiales_extra"
  on public.guia_materiales_extra for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'guia_materiales_extra'
  ) then
    execute 'alter publication supabase_realtime add table public.guia_materiales_extra';
  end if;
end $$;
