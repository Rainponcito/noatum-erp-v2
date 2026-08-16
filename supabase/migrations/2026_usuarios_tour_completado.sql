-- Tutorial de bienvenida (TourGuide.jsx): arranca solo la primera vez que
-- alguien entra a la app, cubriendo toda la app sección por sección.
-- Guardado por CUENTA (no por dispositivo/localStorage) porque varias
-- personas comparten el mismo equipo (tablet de bodega) — así cada quien
-- lo ve una sola vez sin importar en qué dispositivo entre.
-- NO aplicada automáticamente: ejecutar manualmente en Supabase (SQL
-- Editor). Sin esta columna, /api/auth/profile simplemente no manda
-- `tourCompletado` y el tutorial no arranca solo (se puede seguir viendo
-- a mano desde Perfil).
alter table public.usuarios
  add column if not exists tour_completado boolean not null default false;

comment on column public.usuarios.tour_completado is
  'true una vez que la persona terminó o saltó el tutorial de bienvenida (ver components/ui/TourGuide.jsx) — no vuelve a aparecer solo, pero se puede repetir desde Perfil.';
