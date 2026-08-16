-- Institución/ISP (ej. "Movistar Chile S.A.", "VTR Banda Ancha", o
-- "Google LLC" si la conexión viene de un datacenter/VPN) de cada
-- sesión, resuelta junto con ciudad/región/país en el mismo login (ver
-- lib/geoip.js y lib/auth/sessions.js) y guardada en la fila — mismo
-- criterio que 2026_sesiones_activas_geo.sql: se guarda una sola vez,
-- la pestaña "Sesiones" de Perfil solo lee lo que ya quedó ahí.
--
-- NO aplicada automáticamente: ejecutar manualmente en Supabase (SQL
-- Editor). Sin esta migración la app sigue funcionando exactamente
-- igual que antes de este cambio — ciudad/país siguen mostrándose,
-- solo sin la línea de institución (el código cae de vuelta a la
-- consulta sin esta columna si todavía no existe).
--
-- Seguro de volver a correr (add column if not exists).
alter table public.sesiones_activas
  add column if not exists geo_isp text;

comment on column public.sesiones_activas.geo_isp is 'Institución/ISP/organización dueña de la IP según el proveedor de geo-IP (ej. "Movistar Chile S.A.") — null si no se pudo resolver o la IP es privada/local.';
