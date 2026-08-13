-- Sesiones activas por usuario — pantalla "Sesiones" en Perfil (estilo
-- Discord: lista de dispositivos con sesión abierta, cada uno con opción
-- de cerrar sesión remotamente). NO aplicada automáticamente por el
-- asistente: ejecutar manualmente en Supabase (SQL Editor). Sin esta
-- migración la app sigue funcionando exactamente igual que antes — login,
-- switch y oauth-sync intentan registrar la fila pero atrapan el error en
-- silencio si la tabla no existe, y requireRole() deja pasar cualquier
-- sesión cuya fila no encuentre (fail-open: nunca bloquea por un problema
-- de infraestructura ajeno a la sesión en sí). Solo se bloquea cuando
-- "revoked_at" está seteado explícitamente por el propio usuario desde
-- la pestaña Sesiones.
create table if not exists public.sesiones_activas (
  id             uuid primary key default gen_random_uuid(),
  session_id     text not null unique,
  username       text not null,
  dispositivo    text,
  user_agent     text,
  ip             text,
  created_at     timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  revoked_at     timestamptz
);

create index if not exists sesiones_activas_username_idx
  on public.sesiones_activas (username)
  where revoked_at is null;

alter table public.sesiones_activas enable row level security;
-- Sin policies a propósito: mismo criterio que el resto de la base — solo
-- se accede vía service_role desde el backend (ver lib/supabase/server.js),
-- nunca desde el cliente con la clave anon.

comment on table public.sesiones_activas is
  'Un renglón por sesión (login/switch/oauth) para la pantalla "Sesiones" de Perfil. session_id viaja embebido en el cookie firmado (lib/auth/session.js) — nunca se guarda el token completo. revoked_at != null = la persona la cerró remotamente desde otro dispositivo.';
