/*
  Guías a chequear — 2 campos más que aparecen siempre en los reportes
  reales del equipo (ver capturas del grupo de WhatsApp "Chequeo Turno
  A"): OC (orden de compra) y una descripción corta del material/evento
  (ej. "tablero de terreno", "cambio de ubicación"). Ambos opcionales —
  no todo chequeo tiene una OC asociada al momento de subir la guía.

  Ejecutar manualmente en Supabase (SQL Editor), DESPUÉS de
  2026_guias_despacho_packing_list.sql.
*/

alter table public.guias_despacho
  add column if not exists oc text,
  add column if not exists descripcion text;
