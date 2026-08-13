-- ==========================================================================
-- NOATUM ERP · Esquema PostgreSQL (Supabase)
-- Migración 1:1 desde el esquema SQLite original (antiguo lib/db.js).
--
-- Cómo usarlo:
--   1. Abre tu proyecto en supabase.com → SQL Editor → New query.
--   2. Pega y ejecuta este archivo completo.
--   3. Luego ejecuta supabase/data_seed.sql para cargar los datos reales
--      que existían en database.db (SQLite).
--
-- Es idempotente: usa "if not exists" y "on conflict do nothing", así que
-- se puede volver a ejecutar sin duplicar datos ni romper nada si las
-- tablas ya existen.
--
-- Nota sobre nombres de columnas: se mantienen EXACTAMENTE los mismos
-- nombres que usaba SQLite (incluyendo camelCase como "itemId",
-- "fechaHora", "codigoNoatum") para que el código de la aplicación no
-- tenga que cambiar ni un solo `row.campo`. Postgres exige comillas
-- dobles para preservar mayúsculas en los identificadores.
--
-- CORRECCIÓN (v2): "items.id" pasó de texto (IT-0001, ...) a UUID interno
-- (gen_random_uuid()). Item Code y TAG NUNCA fueron ni son claves únicas:
-- dos materiales físicos distintos pueden compartir el mismo Item Code o
-- TAG. El identificador único y visible del material sigue siendo
-- "codigoNoatum" (NTM-000001, ...), que no cambió. Ver el detalle de esta
-- corrección al inicio de 2-data_seed.sql.
-- ==========================================================================

-- ---------------------------------------------------------------------
-- 1. USUARIOS — login propio de la app (no usa Supabase Auth)
-- ---------------------------------------------------------------------
create table if not exists public.usuarios (
  username text primary key,
  name     text not null,
  role     text not null,
  password text not null,
  avatar   text
);

-- ---------------------------------------------------------------------
-- 2. CATALOGOS — listas desplegables configurables (proveedores, etc.)
-- ---------------------------------------------------------------------
create table if not exists public.catalogos (
  id        integer generated always as identity primary key,
  categoria text not null,
  valor     text not null,
  constraint catalogos_categoria_valor_key unique (categoria, valor)
);

-- ---------------------------------------------------------------------
-- 3. ITEMS — Materiales
--
-- REGLA DE NEGOCIO (corrección crítica, ver hilo de migración): Item Code
-- y TAG NO son identificadores únicos en esta bodega. Dos materiales
-- físicos distintos pueden compartir el mismo Item Code o el mismo TAG
-- (por tener distinta descripción, dimensión, modelo, ubicación o fila de
-- origen), y deben quedar como filas independientes. Por eso:
--   - "id" es un UUID interno generado por la base (gen_random_uuid()),
--     sin ningún significado de negocio — es solo la primary key técnica
--     que usan las demás tablas para referenciar el material.
--   - "codigoNoatum" es el identificador único y visible del material
--     (NTM-000001, NTM-000002, ...). Es el único campo con constraint
--     UNIQUE en esta tabla.
--   - "itemCode" y "tag" son atributos descriptivos comunes, NUNCA
--     claves: no tienen (ni deben tener) ningún UNIQUE constraint, y el
--     backend (app/api/items/route.js) nunca los usa para buscar o
--     reutilizar un material automáticamente.
-- ---------------------------------------------------------------------
create table if not exists public.items (
  id               uuid primary key default gen_random_uuid(),
  "codigoNoatum"   text,
  descripcion      text not null,
  proveedor        text,
  tag              text,
  "itemCode"       text,
  unidad           text,
  ubicacion        text,
  custodia         text,
  estado           text,
  "tipoResguardo"  text,
  frecuencia       text,
  guia             text,
  "ordenCompra"    text,
  observaciones    text,
  "fotoCount"      integer default 0
);

create unique index if not exists idx_items_codigo_noatum on public.items ("codigoNoatum");
-- Índices normales (NO unique): itemCode y tag se repiten a propósito.
create index if not exists idx_items_item_code on public.items ("itemCode");
create index if not exists idx_items_tag on public.items (tag);

-- ---------------------------------------------------------------------
-- 4. EJECUCIONES — historial de chequeos de preservación (tabla original)
-- ---------------------------------------------------------------------
create table if not exists public.ejecuciones (
  id                    text primary key,
  "itemId"              uuid references public.items(id) on delete set null,
  "descripcionOriginal" text,
  "tagOriginal"         text,
  fecha                 text,
  protocolo             integer,
  actividades           text, -- JSON string (array serializado, igual que en SQLite)
  turno                 text,
  "estadoCheck"         text,
  observaciones         text,
  vinculo               text,
  hint                  text,
  "fotoCount"           integer default 0
);

create index if not exists idx_ejecuciones_item on public.ejecuciones ("itemId");

-- ---------------------------------------------------------------------
-- 5. MOVIMIENTOS — Recepciones (Entrada) / Despachos (Salida) / Stock
-- ---------------------------------------------------------------------
create table if not exists public.movimientos (
  id              text primary key,
  "itemId"        uuid references public.items(id),
  fecha           text,
  hora            text,
  "fechaHora"     text,
  tipo            text,
  cantidad        double precision,
  usuario         text,
  detalle         text,
  guia            text,
  "ordenCompra"   text,
  fmr             text,
  "pickingTicket" text,
  "fotoCount"     integer default 0
);

create index if not exists idx_movimientos_item on public.movimientos ("itemId");

-- ---------------------------------------------------------------------
-- 6. FOTOS — legado, base64 embebido directamente (se mantiene por
--    compatibilidad con /api/photos, aunque ya no se escriben filas
--    nuevas aquí: las fotos nuevas van a `evidencias` vía R2)
-- ---------------------------------------------------------------------
create table if not exists public.fotos (
  id         integer generated always as identity primary key,
  tipo       text not null,
  "recordId" text not null,
  indice     integer not null,
  data       text not null,
  constraint fotos_tipo_record_indice_key unique (tipo, "recordId", indice)
);

create index if not exists idx_fotos_record on public.fotos (tipo, "recordId");

-- ---------------------------------------------------------------------
-- 7. EVIDENCIAS — fotos de recepciones/despachos/items (ahora en R2)
-- ---------------------------------------------------------------------
create table if not exists public.evidencias (
  id          text primary key,
  "recordId"  text not null,
  tipo        text not null,
  nombre      text not null,
  ruta        text not null,
  "mimeType"  text,
  tamano      integer,
  fecha       text,
  usuario     text,
  estado      text,
  descripcion text
);

create index if not exists idx_evidencias_record on public.evidencias (tipo, "recordId");

-- ---------------------------------------------------------------------
-- 8. VALIDACIONES — reglas de negocio configurables (activo = 0/1)
-- ---------------------------------------------------------------------
create table if not exists public.validaciones (
  id          text primary key,
  nombre      text not null,
  modulo      text not null,
  tipo        text not null,
  valor       text not null,
  activo      integer default 1,
  descripcion text
);

-- ---------------------------------------------------------------------
-- 9. AUDITORIA
-- ---------------------------------------------------------------------
create table if not exists public.auditoria (
  id          integer generated always as identity primary key,
  "fechaHora" text not null,
  usuario     text not null,
  accion      text not null,
  detalle     text not null
);

-- ---------------------------------------------------------------------
-- 10. PROGRAMAS DE PRESERVACION — próxima fecha de chequeo por item
-- ---------------------------------------------------------------------
create table if not exists public.programas_preservacion (
  id              integer generated always as identity primary key,
  item_id         uuid not null references public.items(id) on delete cascade,
  frecuencia_dias integer,
  tipo_resguardo  text,
  protocolos      text,
  ultima_fecha    text,
  proxima_fecha   text,
  estado          text,
  activo          integer default 1
);

create index if not exists idx_prog_pres_item on public.programas_preservacion (item_id);
create index if not exists idx_prog_pres_fecha on public.programas_preservacion (proxima_fecha);
create index if not exists idx_prog_pres_estado on public.programas_preservacion (estado);

-- ---------------------------------------------------------------------
-- 11. PRESERVACIONES — un registro por cada chequeo ejecutado
-- ---------------------------------------------------------------------
create table if not exists public.preservaciones (
  id            text primary key,
  item_id       uuid not null references public.items(id) on delete cascade,
  fecha         text not null,
  usuario       text,
  protocolos    text,
  observacion   text,
  ubicacion     text,
  proxima_fecha text,
  created_at    text
);

create index if not exists idx_pres_item on public.preservaciones (item_id);

-- ---------------------------------------------------------------------
-- 12. EVIDENCIAS DE PRESERVACION — fotos del chequeo (ahora en R2)
-- ---------------------------------------------------------------------
create table if not exists public.evidencias_preservacion (
  id              text primary key,
  preservacion_id text not null references public.preservaciones(id) on delete cascade,
  nombre          text not null,
  ruta            text not null,
  mime_type       text,
  size_bytes      integer,
  usuario         text,
  created_at      text
);

create index if not exists idx_evidencias_pres on public.evidencias_preservacion (preservacion_id);

-- ==========================================================================
-- SEGURIDAD (Row Level Security)
--
-- Se activa RLS en todas las tablas SIN políticas para anon/authenticated.
-- El backend (Next.js API routes, en app/api/**) accede con la
-- SUPABASE_SERVICE_ROLE_KEY, que siempre pasa por encima de RLS. El control
-- de acceso por roles (admin / operador / auditor) lo sigue haciendo la
-- propia aplicación, exactamente igual que con SQLite. La clave pública
-- (anon/publishable, la que empieza con NEXT_PUBLIC_) queda sin ningún
-- acceso directo de lectura/escritura a estas tablas.
-- ==========================================================================
alter table public.usuarios enable row level security;
alter table public.catalogos enable row level security;
alter table public.items enable row level security;
alter table public.ejecuciones enable row level security;
alter table public.movimientos enable row level security;
alter table public.fotos enable row level security;
alter table public.evidencias enable row level security;
alter table public.validaciones enable row level security;
alter table public.auditoria enable row level security;
alter table public.programas_preservacion enable row level security;
alter table public.preservaciones enable row level security;
alter table public.evidencias_preservacion enable row level security;

-- ==========================================================================
-- DATOS POR DEFECTO
-- Idénticos a los que lib/db.js sembraba automáticamente en SQLite la
-- primera vez que arrancaba el servidor. Solo se insertan si no existen
-- (no pisa datos reales ya cargados en usuarios/validaciones).
-- ==========================================================================
insert into public.usuarios (username, name, role, password) values
  ('admin', 'Administrador ERP', 'admin', 'admin123'),
  ('operador', 'Operador de Bodega', 'operador', 'operador123'),
  ('matias', 'MATIAS MIQUELES', 'operador', 'matias123'),
  ('inspector', 'INSPECTOR NOATUM', 'auditor', 'inspector123')
on conflict (username) do nothing;

insert into public.validaciones (id, nombre, modulo, tipo, valor, activo, descripcion) values
  ('picking_ticket_required', 'Picking Ticket Obligatorio', 'despachos', 'boolean', 'false', 1, 'Exige ingresar el Picking Ticket al despachar'),
  ('fmr_required', 'FMR Obligatorio', 'despachos', 'boolean', 'false', 1, 'Exige ingresar la Ficha de Movimiento de Repuesto (FMR)'),
  ('allow_negative_stock', 'Permitir Stock Negativo', 'despachos', 'boolean', 'false', 1, 'Permite despachar más cantidad de la disponible en stock'),
  ('min_photos_preservacion', 'Evidencias Mínimas Preservación', 'preservacion', 'number', '1', 1, 'Cantidad mínima de fotos requeridas al realizar chequeo'),
  ('stock_minimo_alerta', 'Umbral de Stock Bajo', 'stock', 'number', '5', 1, 'Nivel de stock bajo el cual se activa el estado crítico')
on conflict (id) do nothing;
