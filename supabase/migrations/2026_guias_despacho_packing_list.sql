/*
  Guías a chequear — segundo archivo opcional: el packing list. En la
  operación real (ver captura del grupo de WhatsApp "Chequeo Turno A")
  la guía de despacho y el packing list llegan juntos como 2 documentos
  separados del mismo despacho — antes la plataforma solo aceptaba 1
  archivo.

  Ejecutar manualmente en Supabase (SQL Editor), DESPUÉS de
  2026_guias_despacho_numero_camion.sql.
*/

alter table public.guias_despacho
  add column if not exists pl_nombre_archivo text,
  add column if not exists pl_object_key text,
  add column if not exists pl_mime_type text;
