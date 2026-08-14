-- Ubicación aproximada (ciudad/región/país) de cada sesión, resuelta a
-- partir de la IP en el momento del login (ver lib/geoip.js y
-- lib/auth/sessions.js) y guardada junto a la fila — así la pestaña
-- "Accesos" de Administración no depende de golpear un servicio externo
-- cada vez que alguien la mira, solo lee lo que ya quedó guardado.
--
-- NO aplicada automáticamente: ejecutar manualmente en Supabase (SQL
-- Editor). Sin esta migración la app sigue funcionando exactamente
-- igual que antes de este cambio — IP y dispositivo se siguen
-- registrando igual, la pestaña "Accesos" sigue mostrando esas filas,
-- solo sin la columna de ubicación (el código cae de vuelta a la
-- consulta sin estas 3 columnas si todavía no existen).
alter table public.sesiones_activas
  add column if not exists geo_ciudad text,
  add column if not exists geo_region text,
  add column if not exists geo_pais   text;

comment on column public.sesiones_activas.geo_ciudad is 'Ciudad aproximada según la IP al momento del login (ipapi.co) — null si no se pudo resolver o la IP es privada/local.';
comment on column public.sesiones_activas.geo_pais is 'País aproximado según la IP al momento del login.';
