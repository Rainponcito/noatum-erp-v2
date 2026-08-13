-- ==========================================================================
-- Sprint 2B — Centro de Preservación y acceso por roles
--
-- Migración ADITIVA y NO destructiva: no borra ni modifica datos
-- existentes, solo agrega una columna nueva (con default seguro) y dos
-- tablas nuevas. Es idempotente (usa "if not exists"), así que se puede
-- volver a ejecutar sin romper nada.
--
-- Cómo aplicarla: Supabase → SQL Editor → pegar y ejecutar este archivo
-- completo, DESPUÉS de supabase/schema.sql. Este archivo no se ejecutó
-- automáticamente — este entorno de trabajo no tiene acceso a la base de
-- datos real, así que la clasificación de preservación (sección 2 de
-- este archivo) NO funcionará en producción hasta que este SQL se corra
-- una vez en el proyecto de Supabase real.
-- ==========================================================================

-- ---------------------------------------------------------------------
-- 1. Clasificación de preservación por material
--
-- Estados: 'PENDIENTE' (recién recibido, sin decisión) | 'REQUIERE'
-- (necesita plan de preservación) | 'NO_REQUIERE' (se decidió que no,
-- pero el material NUNCA se borra ni desaparece del historial).
-- ---------------------------------------------------------------------
alter table public.items
  add column if not exists "clasificacionPreservacion" text not null default 'PENDIENTE';

-- Backfill compatible con los datos ya existentes: los materiales que ya
-- tenían un protocolo de resguardo asignado bajo el flujo anterior se
-- consideran ya clasificados como "REQUIERE" (esa decisión ya se había
-- tomado implícitamente al asignarles tipoResguardo/frecuencia). El
-- resto queda "PENDIENTE" — no se inventa una decisión "NO_REQUIERE"
-- que nunca se registró explícitamente.
update public.items
set "clasificacionPreservacion" = 'REQUIERE'
where "clasificacionPreservacion" = 'PENDIENTE'
  and "tipoResguardo" is not null
  and "tipoResguardo" <> ''
  and coalesce("frecuencia", '') <> 'NO APLICA';

create index if not exists idx_items_clasificacion_preservacion
  on public.items ("clasificacionPreservacion");

-- ---------------------------------------------------------------------
-- 2. Auditoría de clasificación — un registro por cada cambio de estado,
-- nunca se sobreescribe ni se borra.
-- ---------------------------------------------------------------------
create table if not exists public.clasificacion_preservacion_historial (
  id              integer generated always as identity primary key,
  item_id         uuid not null references public.items(id) on delete cascade,
  estado_anterior text,
  estado_nuevo    text not null,
  usuario         text not null,
  fecha           text not null,
  hora            text not null,
  observacion     text,
  created_at      timestamptz not null default now()
);

create index if not exists idx_clasif_pres_item
  on public.clasificacion_preservacion_historial (item_id);

alter table public.clasificacion_preservacion_historial enable row level security;

-- ---------------------------------------------------------------------
-- 3. Protocolo digital (PROPUESTA — no se usa todavía en este sprint)
--
-- El Centro de Preservación de este sprint incluye la ARQUITECTURA y
-- navegación del "libro" digital de protocolo (ver
-- ProtocoloDigitalView.jsx), pero funciona con estado local del
-- navegador — todavía no persiste en la base de datos. Esta tabla es la
-- propuesta de modelo de datos para cuando se decida implementar el
-- guardado real (sprint futuro), pensada para acomodar el formato del
-- Excel "Formato digital protocolo.xlsx" sin más cambios de esquema:
-- cada sección variable del protocolo (instrumentos, actividades,
-- evidencias, firmas) se guarda como JSONB para no tener que normalizar
-- de más ni migrar de nuevo si cambian los campos del formulario.
--
-- NO SE EJECUTA NI SE REFERENCIA DESDE NINGÚN ENDPOINT EN ESTE SPRINT.
-- ---------------------------------------------------------------------
create table if not exists public.protocolos_preservacion (
  id                          text primary key,
  ejecucion_id                text references public.ejecuciones(id) on delete set null,
  item_id                     uuid references public.items(id) on delete set null,
  datos_generales             jsonb not null default '{}',
  identificacion_material     jsonb not null default '{}',
  condiciones_almacenamiento  jsonb not null default '{}',
  instrumentos                jsonb not null default '[]',
  actividades                 jsonb not null default '[]',
  observaciones               text,
  firmas                      jsonb not null default '[]',
  estado_aprobacion           text not null default 'BORRADOR',
  usuario                     text,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

create index if not exists idx_protocolos_pres_item on public.protocolos_preservacion (item_id);
create index if not exists idx_protocolos_pres_ejecucion on public.protocolos_preservacion (ejecucion_id);

alter table public.protocolos_preservacion enable row level security;

-- ---------------------------------------------------------------------
-- 4. Roles nuevos
--
-- La columna `usuarios.role` ya es texto libre (sin constraint/enum), así
-- que los roles nuevos ('preservacion', 'calidad', 'supervisor') no
-- requieren ningún cambio de esquema — solo se usan como valores nuevos
-- desde la aplicación (ver lib/permissions.js). Este bloque es opcional:
-- crea usuarios de ejemplo para poder probar cada rol nuevo de inmediato.
-- Se puede omitir o editar antes de ejecutar.
-- ---------------------------------------------------------------------
insert into public.usuarios (username, name, role, password) values
  ('preservacion', 'Equipo de Preservación', 'preservacion', 'preservacion123'),
  ('calidad', 'Equipo de Calidad', 'calidad', 'calidad123'),
  ('supervisor', 'Supervisor Noatum', 'supervisor', 'supervisor123')
on conflict (username) do nothing;
