-- ---------------------------------------------------------------------
-- Registro de carga/descarga de camión — para operadores de grúa
-- horquilla y telescópica. Es un botón suelto ("hice una carga/descarga
-- ahora"), sin ligarlo a un despacho/recepción/guía puntual: solo cuenta
-- volumen de trabajo físico para el avance por turno (ver
-- app/api/actividad/ranking/route.js).
-- ---------------------------------------------------------------------
create table if not exists public.cargas_descargas_camion (
  id         uuid primary key default gen_random_uuid(),
  usuario    text not null,
  tipo       text not null check (tipo in ('carga', 'descarga')),
  created_at timestamptz not null default now()
);

create index if not exists idx_cargas_descargas_usuario on public.cargas_descargas_camion (usuario);
create index if not exists idx_cargas_descargas_fecha on public.cargas_descargas_camion (created_at desc);
alter table public.cargas_descargas_camion enable row level security;

drop policy if exists "realtime_select_cargas_descargas_camion" on public.cargas_descargas_camion;
create policy "realtime_select_cargas_descargas_camion"
  on public.cargas_descargas_camion for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));
