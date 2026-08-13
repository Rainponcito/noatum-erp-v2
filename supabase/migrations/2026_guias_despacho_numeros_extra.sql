/*
  Guías a chequear — a veces un mismo chequeo cubre más de una guía de
  despacho junta (ej. reportes reales del equipo: "GD: 220414 y
  223416"). guias_despacho.numero_guia/camion siguen siendo el par
  principal; esta tabla guarda pares adicionales que se agregan con el
  "+" en la pantalla de chequeo — mismo patrón que
  2026_guias_despacho_chequeo.sql (guia_chequeo_items): tabla hija +
  RLS + realtime.

  Ejecutar manualmente en Supabase (SQL Editor), DESPUÉS de
  2026_guias_despacho_datos_chequeo.sql.
*/

create table if not exists public.guia_numeros_extra (
  id          uuid primary key default gen_random_uuid(),
  guia_id     uuid not null references public.guias_despacho(id) on delete cascade,
  numero_guia text,
  camion      text,
  orden       integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists idx_guia_numeros_extra_guia on public.guia_numeros_extra (guia_id);
alter table public.guia_numeros_extra enable row level security;

drop policy if exists "realtime_select_guia_numeros_extra" on public.guia_numeros_extra;
create policy "realtime_select_guia_numeros_extra"
  on public.guia_numeros_extra for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'guia_numeros_extra'
  ) then
    execute 'alter publication supabase_realtime add table public.guia_numeros_extra';
  end if;
end $$;
