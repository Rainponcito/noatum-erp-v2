-- ==========================================================================
-- SPRINT MAESTRO — Protocolo Digital de Preservación (persistencia real)
--
-- Migración ADITIVA y NO destructiva. No modifica ni borra ninguna tabla
-- existente (items, ejecuciones, preservaciones, programas_preservacion,
-- clasificacion_preservacion_historial siguen intactas y con la misma
-- semántica). Todo lo de este archivo es NUEVO.
--
-- DIAGNÓSTICO PREVIO (ver informe de entrega para el detalle completo):
-- el sistema ya tiene TRES tablas que registran el mismo evento de
-- "chequeo/ejecución de preservación" por separado y sincronizadas a mano
-- desde app/api/ejecuciones/route.js: `ejecuciones` (tabla original),
-- `preservaciones` (duplicado parcial con distinto naming: snake_case,
-- item_id vs itemId) y `programas_preservacion` (estado agregado por
-- material). Es deuda técnica real, no se reescribe en este sprint por
-- riesgo de romper Historial/Dashboard/KPIs que ya leen de esas tablas —
-- ver sección "Deuda técnica" del informe. Las tablas nuevas de este
-- archivo son el ÚNICO sistema de Protocolo Digital: cuando un protocolo
-- se finaliza, se sigue escribiendo también un registro en `ejecuciones`
-- (vía el mismo endpoint ya probado) para no duplicar lógica de KPIs.
--
-- Cómo aplicarla: Supabase → SQL Editor → pegar y ejecutar este archivo
-- completo, DESPUÉS de supabase/schema.sql y de
-- supabase/migrations/2026_sprint2b_centro_preservacion.sql.
-- ==========================================================================

-- ---------------------------------------------------------------------
-- 1. Correlativo de número de protocolo (PRE-AAAA-000001)
--
-- Secuencia global (no reinicia por año) para evitar condiciones de
-- carrera al calcular "el próximo número del año X" bajo concurrencia.
-- El número final se compone como PRE-<año de creación>-<secuencia
-- global, 6 dígitos>. Es único y correlativo por diseño de secuencia de
-- Postgres (segura ante concurrencia, no se calcula en el frontend).
-- ---------------------------------------------------------------------
create sequence if not exists public.protocolo_numero_seq start 1;

create or replace function public.siguiente_numero_protocolo()
returns text
language plpgsql
as $$
declare
  n bigint;
begin
  n := nextval('public.protocolo_numero_seq');
  return 'PRE-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 6, '0');
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Protocolo de preservación — cabecera
--
-- Estados: BORRADOR (recién creado / en edición) | EN_PROCESO (checklist
-- iniciado) | FINALIZADO (checklist completo, PDF generado) | APROBADO |
-- RECHAZADO | REABIERTO (solo Admin puede reabrir uno finalizado).
--
-- Campos "de negocio" que se necesitan buscar/filtrar/reportar quedan
-- como columnas reales (no adentro de JSON), tal como pide el sprint.
-- El resto de encabezados editables del Excel (los que no tienen
-- naturaleza de filtro/reporte) van en `datos_generales` (jsonb).
-- ---------------------------------------------------------------------
create table if not exists public.protocolos_preservacion (
  id                    uuid primary key default gen_random_uuid(),
  numero_protocolo      text not null unique default public.siguiente_numero_protocolo(),
  item_id               uuid not null references public.items(id) on delete restrict,
  ejecucion_id          text references public.ejecuciones(id) on delete set null,

  estado                text not null default 'BORRADOR'
                          check (estado in ('BORRADOR','EN_PROCESO','FINALIZADO','APROBADO','RECHAZADO','REABIERTO')),

  -- Columnas reales para búsqueda/reporte (Fase 3 filtros globales)
  codigo_noatum         text,
  tag                   text,
  item_code             text,
  proveedor             text,
  ubicacion             text,
  responsable           text,
  fecha_trabajo         text,

  -- Resto de encabezados del Excel editables (título, código de formato,
  -- revisión, obra, PO/OC, área, sector, especificaciones, disciplina,
  -- tipo de mantenimiento, frecuencia, estado de bodega, etc.)
  datos_generales       jsonb not null default '{}',
  identificacion        jsonb not null default '{}',
  condiciones_almacenamiento jsonb not null default '{}',
  observaciones         text,

  -- true = al editar encabezados también se actualizó la ficha maestra
  -- del material (acción exclusiva de Admin, ver Fase 7).
  actualizo_ficha_material boolean not null default false,

  autoguardado_en       timestamptz,
  finalizado_en         timestamptz,
  usuario_creacion      text not null,
  usuario_actualizacion text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists idx_protocolos_item on public.protocolos_preservacion (item_id);
create index if not exists idx_protocolos_estado on public.protocolos_preservacion (estado);
create index if not exists idx_protocolos_numero on public.protocolos_preservacion (numero_protocolo);
create index if not exists idx_protocolos_proveedor on public.protocolos_preservacion (proveedor);
create index if not exists idx_protocolos_ubicacion on public.protocolos_preservacion (ubicacion);

alter table public.protocolos_preservacion enable row level security;

-- ---------------------------------------------------------------------
-- 3. Instrumentos utilizados (múltiples por protocolo)
-- ---------------------------------------------------------------------
create table if not exists public.protocolo_instrumentos (
  id                   uuid primary key default gen_random_uuid(),
  protocolo_id         uuid not null references public.protocolos_preservacion(id) on delete cascade,
  aplica               boolean not null default true,
  instrumento          text,
  marca                text,
  serie                text,
  modelo               text,
  certificado          text,
  fecha_vencimiento_calibracion date,
  orden                integer not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists idx_protocolo_instrumentos_protocolo on public.protocolo_instrumentos (protocolo_id);
alter table public.protocolo_instrumentos enable row level security;

-- ---------------------------------------------------------------------
-- 4. Actividades configurables (catálogo, editable desde Administración)
-- ---------------------------------------------------------------------
create table if not exists public.actividades_protocolo_config (
  codigo                    text primary key,
  nombre                    text not null,
  unidad                    text,
  requiere_evidencia_si_no_cumple boolean not null default false,
  activo                    boolean not null default true,
  orden                     integer not null default 0
);

insert into public.actividades_protocolo_config (codigo, nombre, unidad, orden) values
  ('01', 'Giro de Eje', null, 1),
  ('02', 'Temperatura', '°C', 2),
  ('03', 'Humedad relativa', '%', 3),
  ('04', 'Inspección Visual', null, 4),
  ('05', 'Voltaje del circuito de calentamiento', 'V', 5),
  ('06', 'Corriente del circuito de calentamiento', 'A', 6),
  ('07', 'Control de Presión', 'PSI', 7),
  ('08', 'Medición de Aislación', null, 8),
  ('09', 'Control de Polución', null, 9),
  ('10', 'Lubricación', null, 10)
on conflict (codigo) do nothing;

-- ---------------------------------------------------------------------
-- 5. Checklist de actividades ejecutadas por protocolo
-- ---------------------------------------------------------------------
create table if not exists public.protocolo_actividades (
  id                   uuid primary key default gen_random_uuid(),
  protocolo_id         uuid not null references public.protocolos_preservacion(id) on delete cascade,
  codigo               text not null,
  nombre               text not null,
  cumple               text check (cumple in ('CUMPLE','NO_CUMPLE','NO_APLICA')),
  valor                text,
  unidad               text,
  observacion          text,
  responsable          text,
  fecha_hora           timestamptz,
  orden                integer not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists idx_protocolo_actividades_protocolo on public.protocolo_actividades (protocolo_id);
alter table public.protocolo_actividades enable row level security;

-- ---------------------------------------------------------------------
-- 6. Evidencias del protocolo, por categoría
-- ---------------------------------------------------------------------
create table if not exists public.protocolo_evidencias (
  id                   uuid primary key default gen_random_uuid(),
  protocolo_id         uuid not null references public.protocolos_preservacion(id) on delete cascade,
  actividad_id         uuid references public.protocolo_actividades(id) on delete set null,
  categoria            text not null check (categoria in ('ANTES','DURANTE','DESPUES','ACTIVIDAD','DOCUMENTO')),
  object_key           text not null,
  nombre_archivo       text,
  usuario              text not null,
  created_at           timestamptz not null default now()
);

create index if not exists idx_protocolo_evidencias_protocolo on public.protocolo_evidencias (protocolo_id);
alter table public.protocolo_evidencias enable row level security;

-- ---------------------------------------------------------------------
-- 7. Aprobaciones / firmas
-- ---------------------------------------------------------------------
create table if not exists public.protocolo_aprobaciones (
  id                   uuid primary key default gen_random_uuid(),
  protocolo_id         uuid not null references public.protocolos_preservacion(id) on delete cascade,
  rol                  text not null,
  nombre               text,
  fecha                text,
  orden                integer not null default 0
);

create index if not exists idx_protocolo_aprobaciones_protocolo on public.protocolo_aprobaciones (protocolo_id);
alter table public.protocolo_aprobaciones enable row level security;

-- ---------------------------------------------------------------------
-- 8. Historial de auditoría a nivel de protocolo (edición de encabezados,
-- edición del número, reapertura, cambios de estado). Nunca se borra.
-- ---------------------------------------------------------------------
create table if not exists public.protocolo_historial (
  id              integer generated always as identity primary key,
  protocolo_id    uuid not null references public.protocolos_preservacion(id) on delete cascade,
  tipo_evento     text not null, -- CREACION | EDICION_ENCABEZADO | EDICION_NUMERO | CAMBIO_ESTADO | REAPERTURA | FINALIZACION
  campo           text,
  valor_anterior  text,
  valor_nuevo     text,
  motivo          text,
  usuario         text not null,
  fecha           text not null,
  hora            text not null,
  created_at      timestamptz not null default now()
);

create index if not exists idx_protocolo_historial_protocolo on public.protocolo_historial (protocolo_id);

-- ---------------------------------------------------------------------
-- 9. PDFs generados (versionados)
-- ---------------------------------------------------------------------
create table if not exists public.protocolo_pdfs (
  id             uuid primary key default gen_random_uuid(),
  protocolo_id   uuid not null references public.protocolos_preservacion(id) on delete cascade,
  version        integer not null,
  object_key     text not null,
  usuario        text not null,
  created_at     timestamptz not null default now(),
  unique (protocolo_id, version)
);

create index if not exists idx_protocolo_pdfs_protocolo on public.protocolo_pdfs (protocolo_id);
alter table public.protocolo_pdfs enable row level security;

-- ---------------------------------------------------------------------
-- 10. Configuración de destinatarios de correo (por defecto / por
-- proveedor / por área). Sin proveedor de correo configurado, estas
-- filas se guardan igual pero el envío queda en estado PENDIENTE con
-- motivo "proveedor no configurado" (ver Fase 13 en el código).
-- ---------------------------------------------------------------------
create table if not exists public.correo_configuracion (
  id                integer generated always as identity primary key,
  alcance           text not null default 'DEFAULT', -- 'DEFAULT' | 'PROVEEDOR' | 'AREA'
  valor_alcance     text, -- nombre del proveedor/área si alcance no es DEFAULT
  destinatarios     text[] not null default '{}',
  cc                text[] not null default '{}',
  asunto_template   text not null default 'Protocolo de Preservación {{numero_protocolo}} — {{codigo_noatum}}',
  cuerpo_template   text not null default 'Se adjunta el protocolo de preservación {{numero_protocolo}} correspondiente al material {{codigo_noatum}} ({{descripcion}}).',
  envio_automatico  boolean not null default false,
  activo            boolean not null default true,
  updated_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 11. Historial de correos enviados
-- ---------------------------------------------------------------------
create table if not exists public.protocolo_correo_historial (
  id                integer generated always as identity primary key,
  protocolo_id      uuid not null references public.protocolos_preservacion(id) on delete cascade,
  destinatarios     text[] not null default '{}',
  cc                text[] not null default '{}',
  asunto            text,
  estado            text not null default 'PENDIENTE' check (estado in ('ENVIADO','PENDIENTE','ERROR')),
  mensaje_proveedor text,
  usuario           text not null,
  created_at        timestamptz not null default now()
);

create index if not exists idx_protocolo_correo_historial_protocolo on public.protocolo_correo_historial (protocolo_id);

-- ---------------------------------------------------------------------
-- 12. Consultas de verificación (ejecutar después de aplicar todo lo
-- anterior, para confirmar que quedó bien instalado)
-- ---------------------------------------------------------------------
-- select public.siguiente_numero_protocolo();  -- debe devolver algo como PRE-2026-000001
-- select count(*) from public.actividades_protocolo_config;  -- debe ser 10
-- select table_name from information_schema.tables where table_schema='public' and table_name like 'protocolo%';

-- ---------------------------------------------------------------------
-- 13. Plan de rollback NO destructivo (solo si hiciera falta deshacer
-- este sprint puntual — no borra nada de items/ejecuciones/usuarios):
-- ---------------------------------------------------------------------
-- drop table if exists public.protocolo_correo_historial;
-- drop table if exists public.correo_configuracion;
-- drop table if exists public.protocolo_pdfs;
-- drop table if exists public.protocolo_historial;
-- drop table if exists public.protocolo_aprobaciones;
-- drop table if exists public.protocolo_evidencias;
-- drop table if exists public.protocolo_actividades;
-- drop table if exists public.actividades_protocolo_config;
-- drop table if exists public.protocolo_instrumentos;
-- drop table if exists public.protocolos_preservacion;
-- drop function if exists public.siguiente_numero_protocolo();
-- drop sequence if exists public.protocolo_numero_seq;
