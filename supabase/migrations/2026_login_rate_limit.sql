-- ==========================================================================
-- Límite de intentos de login persistente.
--
-- Reemplaza el freno anterior (Map en memoria, lib/auth/loginRateLimit.js)
-- que solo frenaba intentos repetidos dentro de UNA instancia de función
-- de Vercel — con varias instancias corriendo en paralelo, un atacante
-- podía repartir sus intentos entre ellas y esquivar el límite del todo.
-- Esta tabla es la fuente de verdad compartida entre todas las instancias.
--
-- Solo el backend (service role, vía getSupabaseAdmin) toca esta tabla.
-- RLS queda activado sin ninguna política — eso deniega todo acceso a
-- cualquier rol autenticado normal, la service role sigue teniendo
-- acceso total porque bypassa RLS por diseño de Supabase.
-- ==========================================================================

create table if not exists public.login_intentos (
  clave             text primary key,
  intentos          integer not null default 1,
  primer_intento_at timestamptz not null default now(),
  bloqueado_hasta   timestamptz
);

alter table public.login_intentos enable row level security;
