/*
  Guías a chequear — los datos de la guía (N° de guía, camión, OC,
  descripción, observaciones) pasan a completarse durante el CHEQUEO,
  no al subir el archivo: quien sube la guía muchas veces solo saca una
  foto rápido y no tiene todos los datos a mano; quien la toma para
  chequearla sí los va viendo material por material. numero_guia/camion
  ya existían (antes obligatorios al subir, ahora se completan después,
  por eso ninguno lleva "not null"). Se agregan los campos que faltaban:
  proveedor, fecha de llegada, fecha de recibido, fecha de chequeo y
  N° de parte/TAG.

  Ejecutar manualmente en Supabase (SQL Editor), DESPUÉS de
  2026_guias_despacho_oc_descripcion.sql.
*/

alter table public.guias_despacho
  add column if not exists proveedor text,
  add column if not exists fecha_llegada date,
  add column if not exists fecha_recibido date,
  add column if not exists fecha_chequeo date,
  add column if not exists numero_parte text;
