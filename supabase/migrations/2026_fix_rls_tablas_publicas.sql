-- ==========================================================================
-- FIX CRÍTICO: 5 tablas quedaron públicamente accesibles (RLS deshabilitado)
--
-- El linter de seguridad de Supabase detectó "Table publicly accessible"
-- (rls_disabled_in_public). Causa real, confirmada en el código fuente de
-- las migraciones:
--
-- 1. `instrumentos_catalogo` (2026_catalogo_maestro_preservacion.sql) y
--    `actividades_protocolo_config`, `protocolo_historial`,
--    `correo_configuracion`, `protocolo_correo_historial`
--    (2026_sprint_maestro_protocolo_digital.sql) nunca tuvieron
--    `enable row level security` en su migración de creación — a
--    diferencia de las demás tablas del mismo archivo, que sí la tienen.
-- 2. 2026_realtime_global_operativo.sql sí creó políticas SELECT para
--    instrumentos_catalogo / protocolo_historial / protocolo_correo_historial,
--    pero una política no hace nada si la tabla nunca activó RLS — quedaron
--    inertes, y la tabla siguió 100% pública vía PostgREST: cualquiera con
--    la project URL + anon key podía leer, editar y borrar todo.
--
-- Este archivo solo activa RLS en las 5 tablas. Las políticas SELECT de
-- instrumentos_catalogo / protocolo_historial / protocolo_correo_historial
-- ya existen (de la migración realtime) y empiezan a aplicar solas apenas
-- se activa RLS acá — no hace falta recrearlas. `actividades_protocolo_config`
-- y `correo_configuracion` no tienen ninguna política: con RLS activo y sin
-- políticas quedan bloqueadas para anon/authenticated y accesibles solo vía
-- service_role — que es como el backend de la app ya las lee/escribe hoy
-- (ningún endpoint usa la anon key para estas dos, ver app/api/instrumentos
-- y app/api/protocolos/[id]/correo).
--
-- Cómo aplicarla: Supabase → SQL Editor → pegar y ejecutar este archivo
-- completo. Es seguro correrlo en cualquier momento, no borra ni modifica
-- datos, solo activa el flag de RLS.
-- ==========================================================================

alter table public.instrumentos_catalogo enable row level security;
alter table public.actividades_protocolo_config enable row level security;
alter table public.protocolo_historial enable row level security;
alter table public.correo_configuracion enable row level security;
alter table public.protocolo_correo_historial enable row level security;

-- ---------------------------------------------------------------------
-- Verificación (ejecutar después de aplicar lo anterior):
--
-- select tablename, rowsecurity from pg_tables
-- where schemaname = 'public'
--   and tablename in (
--     'instrumentos_catalogo', 'actividades_protocolo_config',
--     'protocolo_historial', 'correo_configuracion',
--     'protocolo_correo_historial'
--   );
--
-- Las 5 filas deben mostrar rowsecurity = true. También conviene volver a
-- correr el Security Advisor de Supabase (Project → Advisors → Security)
-- y confirmar que "rls_disabled_in_public" ya no aparece para estas tablas.
-- ---------------------------------------------------------------------
