-- Modo mantenimiento de toda la app: una sola fila ('global') que Soporte
-- prende y apaga desde Perfil → Mi cuenta. Mientras está activo, nadie que
-- no sea Soporte puede usar el sistema: el backend rechaza todas las
-- llamadas (ver lib/auth/requireRole.js), el login rechaza a cualquier rol
-- que no sea Soporte (app/api/auth/login/route.js) y el frontend muestra la
-- pantalla de mantenimiento (components/ui/MantenimientoScreen.jsx).
--
-- NO aplicada automáticamente: ejecutar manualmente en Supabase (SQL
-- Editor). Segura de volver a correr.
create table if not exists public.mantenimiento_config (
  id             text primary key,
  activo         boolean not null default false,
  mensaje        text,
  actualizado_por text,
  actualizado_at timestamptz not null default now()
);

alter table public.mantenimiento_config enable row level security;
-- Sin policies a propósito, mismo criterio que el resto de la base: solo
-- se accede vía service_role desde el backend.

insert into public.mantenimiento_config (id, activo)
values ('global', false)
on conflict (id) do nothing;
