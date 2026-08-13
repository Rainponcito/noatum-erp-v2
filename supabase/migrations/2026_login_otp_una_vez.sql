-- ==========================================================================
-- El código de WhatsApp deja de pedirse en TODOS los inicios de sesión:
-- ahora se pide una sola vez por número cargado, y se vuelve a pedir
-- solo cuando corresponde (contraseña restablecida, o el Administrador
-- cambia el número de WhatsApp del usuario).
-- ==========================================================================

alter table public.usuarios
  add column if not exists whatsapp_verificado boolean not null default false;
