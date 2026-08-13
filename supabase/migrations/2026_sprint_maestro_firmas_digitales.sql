-- ==========================================================================
-- SPRINT MAESTRO — Firma digital real (dedo / mouse) en el Protocolo Digital
--
-- Migración ADITIVA y NO destructiva, complementaria de
-- 2026_sprint_maestro_protocolo_digital.sql (aplicar DESPUÉS de esa y de
-- 2026_sprint_maestro_protocolo_atomicidad.sql). Solo agrega dos columnas
-- nullable a una tabla ya existente — no borra ni modifica ninguna fila,
-- no cambia el tipo de ninguna columna existente.
--
-- QUÉ RESUELVE: hasta ahora "firmar" un protocolo era solo escribir un
-- nombre y una fecha en texto. Esto agrega la firma trazada de verdad
-- (con el dedo en mobile o con el mouse en escritorio, vía canvas) — se
-- sube como PNG a Cloudflare R2 (mismo bucket que las evidencias) y se
-- referencia acá con su object_key, igual que ya se hace con las fotos
-- en protocolo_evidencias.
-- ==========================================================================

alter table public.protocolo_aprobaciones
  add column if not exists firma_object_key text;

alter table public.protocolo_aprobaciones
  add column if not exists firmado_en timestamptz;

-- ---------------------------------------------------------------------
-- Consultas de verificación
-- ---------------------------------------------------------------------
-- select column_name from information_schema.columns
-- where table_name = 'protocolo_aprobaciones' and column_name in ('firma_object_key','firmado_en');
-- -- deben aparecer las 2 filas

-- ---------------------------------------------------------------------
-- Plan de rollback NO destructivo (no borra ninguna firma ya guardada,
-- solo el espacio para guardarlas — si se revierte, las firmas ya
-- subidas a R2 quedan huérfanas pero no se borran de R2):
-- ---------------------------------------------------------------------
-- alter table public.protocolo_aprobaciones drop column if exists firmado_en;
-- alter table public.protocolo_aprobaciones drop column if exists firma_object_key;
