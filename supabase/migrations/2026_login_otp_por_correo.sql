-- ==========================================================================
-- El código de verificación del login pasa a mandarse por correo en vez
-- de WhatsApp (WhatsApp exige una plantilla de negocio aprobada por
-- Meta/Twilio, que a su vez exige pasar la cuenta de Twilio a modo
-- pago — se deja para más adelante). El correo ya es un campo
-- obligatorio de todo usuario y el envío ya está andando (recuperar
-- contraseña usa el mismo transporte), así que no hace falta contratar
-- nada nuevo.
--
-- Se renombra la columna en vez de agregar una nueva: es la misma idea
-- ("¿ya verificó el segundo paso una vez?"), solo cambia el canal.
-- ==========================================================================

alter table public.usuarios
  rename column whatsapp_verificado to otp_verificado;
