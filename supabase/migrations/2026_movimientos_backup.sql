-- ==========================================================================
-- Respaldo de movimientos editados/eliminados.
--
-- Hoy PUT/DELETE en /api/movimientos/[id] modifican o borran una fila de
-- `movimientos` para siempre, sin dejar ningún rastro de cómo era antes
-- ni de quién lo hizo — si alguien borra un movimiento por error (o a
-- propósito), esa recepción/despacho real desaparece sin dejar huella.
--
-- Esta tabla guarda una COPIA COMPLETA de la fila justo antes de
-- editarla o borrarla (la inserta el propio backend, en
-- app/api/movimientos/[id]/route.js, antes de tocar la fila original) —
-- es la fuente de la que se podría reconstruir un movimiento borrado por
-- error. Solo el backend (service role) la toca; RLS activado sin
-- ninguna política deniega el acceso a cualquier rol autenticado normal.
-- ==========================================================================

create table if not exists public.movimientos_backup (
  id            bigint generated always as identity primary key,
  movimiento_id text not null,
  accion        text not null check (accion in ('UPDATE', 'DELETE')),
  datos         jsonb not null,
  usuario       text not null,
  fecha         text not null,
  hora          text not null,
  created_at    timestamptz not null default now()
);

create index if not exists idx_movimientos_backup_movimiento_id on public.movimientos_backup (movimiento_id);

alter table public.movimientos_backup enable row level security;
