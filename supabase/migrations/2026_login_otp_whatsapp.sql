-- ==========================================================================
-- Verificación en dos pasos por WhatsApp al iniciar sesión.
--
-- Agrega el número de WhatsApp por usuario (lo carga un Administrador
-- desde Gestión de usuarios) y una tabla de códigos de un solo uso para
-- el segundo paso del login (contraseña correcta -> código de 4 dígitos
-- enviado por WhatsApp -> recién ahí se crea la sesión real).
--
-- Solo el backend (service role) toca `login_otp` — nunca se expone a
-- ningún rol autenticado ni a un cliente sin autenticar. RLS activado
-- sin ninguna política deniega todo acceso salvo el del service role.
-- ==========================================================================

alter table public.usuarios add column if not exists whatsapp text;

create table if not exists public.login_otp (
  token         text primary key,
  username      text not null,
  codigo_hash   text not null,
  intentos      integer not null default 0,
  reenvios      integer not null default 0,
  expira        timestamptz not null,
  ultimo_envio  timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create index if not exists idx_login_otp_username on public.login_otp (username);

alter table public.login_otp enable row level security;
