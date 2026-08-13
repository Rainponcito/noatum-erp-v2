-- Correo de cada usuario — a partir de ahora obligatorio al crear una
-- cuenta (autoregistro o admin), para poder restablecer la contraseña
-- por correo (ver /api/auth/forgot-password). Nullable acá porque las
-- cuentas ya existentes no lo tienen cargado; se completa recién cuando
-- un admin las edita o la persona se vuelve a registrar.
alter table public.usuarios
  add column if not exists email text;

-- Único por correo (case-insensitive), pero permite múltiples NULL —
-- las cuentas viejas sin correo cargado no chocan entre sí.
create unique index if not exists usuarios_email_key
  on public.usuarios (lower(email))
  where email is not null;
