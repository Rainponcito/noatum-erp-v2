-- Flujo "¿Olvidaste tu contraseña?" — columnas para el token de reseteo.
-- NO aplicada automáticamente por el asistente: ejecutar manualmente en
-- Supabase (SQL Editor) cuando quieras habilitar el envío real de correos
-- de recuperación. Sin esta migración, /api/auth/forgot-password sigue
-- respondiendo con el mensaje genérico de éxito (para no filtrar si el
-- usuario existe) pero no llega a generar ni enviar ningún token — el
-- catch en el endpoint lo deja pasar en silencio hasta que estas columnas
-- existan.

alter table public.usuarios
  add column if not exists reset_token_hash text,
  add column if not exists reset_token_expires timestamptz;

comment on column public.usuarios.reset_token_hash is
  'Hash SHA-256 del token de un solo uso enviado por correo para restablecer la contraseña. Nunca se guarda el token en texto plano.';
comment on column public.usuarios.reset_token_expires is
  'Vencimiento del token de reseteo (normalmente 1 hora desde su emisión). Un token vencido se trata como inválido aunque el hash coincida.';
