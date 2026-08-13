/*
  Guías a chequear — agrega los datos que se piden ANTES de subir el
  archivo: número de guía (impreso en el papel) y el camión/patente que
  hizo el despacho. Antes solo se pedía el archivo + observaciones —
  esto ayuda a identificar la guía en la lista sin tener que abrir el
  archivo (que hoy se mostraba con el nombre crudo del celular, ej.
  "WhatsApp_Image_2026-07-31_at_10.19...").

  Ejecutar manualmente en Supabase (SQL Editor), DESPUÉS de
  2026_guias_despacho_chequeo.sql.
*/

alter table public.guias_despacho
  add column if not exists numero_guia text,
  add column if not exists camion text;

create index if not exists idx_guias_despacho_numero_guia on public.guias_despacho (numero_guia);
