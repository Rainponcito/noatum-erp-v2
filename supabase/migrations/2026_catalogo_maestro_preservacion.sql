/*
  Catalogo maestro de Preservacion - Fase 1 del rediseno del Protocolo
  Digital. Antes de tocar el formulario/PDF, se necesita una fuente de
  verdad unica para los datos que hoy se escriben a mano y distinto en
  cada protocolo (instrumentos, nomenclatura de trabajos, frecuencias,
  tipos de mantenimiento, estado de bodega, tipos de almacenamiento).

  NO se aplica sola: ejecutar manualmente en Supabase (SQL Editor) igual
  que el resto de migraciones de este proyecto.
*/

/*
  1. Instrumentos de medicion - catalogo maestro real, distinto del
  generico "catalogos" (categoria/valor) de mas abajo: un instrumento
  necesita varios campos estructurados (marca, modelo, serie,
  certificado, fecha de calibracion), no un solo valor de texto.

  Al seleccionar un instrumento en un protocolo, sus datos se copian
  (snapshot) a la fila de protocolo_instrumentos en ese momento, asi
  un protocolo ya finalizado no cambia retroactivamente si mas
  adelante se actualiza la fecha de calibracion aqui. La columna
  instrumento_catalogo_id agregada abajo queda solo como referencia de
  origen, nunca como fuente en tiempo real para un protocolo ya
  guardado.
*/
create table if not exists public.instrumentos_catalogo (
  id                  uuid primary key default gen_random_uuid(),
  nombre              text not null,
  marca               text,
  modelo              text,
  numero_serie        text,
  numero_certificado  text,
  fecha_calibracion   date,
  activo              boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint instrumentos_catalogo_nombre_serie_key unique (nombre, numero_serie)
);

create index if not exists idx_instrumentos_catalogo_activo on public.instrumentos_catalogo (activo);

comment on table public.instrumentos_catalogo is
  'Catalogo maestro de instrumentos de medicion para protocolos de preservacion. Fuente de verdad unica: marca/modelo/serie/certificado/calibracion se definen una sola vez aqui, no se vuelven a escribir a mano en cada protocolo.';

/*
  Referencia de origen en las filas de instrumentos ya usadas en un
  protocolo (protocolo_instrumentos, ver
  2026_sprint_maestro_protocolo_digital.sql). Nullable a proposito:
  instrumentos cargados a mano antes de esta migracion, o
  excepcionalmente sin catalogo, siguen siendo validos.
*/
alter table public.protocolo_instrumentos
  add column if not exists instrumento_catalogo_id uuid references public.instrumentos_catalogo(id);

/*
  2. Catalogo generico (categoria/valor): se le agrega un codigo corto
  opcional para categorias tipo "nomenclatura" que necesitan mostrar
  una sigla (L, G, C...) ademas de la etiqueta completa. Las
  categorias existentes (proveedores, ubicaciones, etc.) no usan esta
  columna, queda simplemente en null para ellas.
*/
alter table public.catalogos add column if not exists codigo text;

comment on column public.catalogos.codigo is
  'Sigla corta opcional (ej. "L" para Limpieza en trabajosRealizados). Null para las categorias que no la necesitan.';

/*
  3. Semillas de las nuevas categorias del catalogo maestro
*/

/*
  Nomenclatura de trabajos realizados (checkboxes L/G/C/I/M/R del
  documento fisico), distinto de actividades_protocolo_config (codigos
  01-10 de "Verificacion de la actividad"): son dos tablas separadas
  del mismo documento.
*/
insert into public.catalogos (categoria, codigo, valor) values
  ('trabajosRealizados', 'L', 'Limpieza'),
  ('trabajosRealizados', 'G', 'Giro de Eje'),
  ('trabajosRealizados', 'C', 'Conexion Heater'),
  ('trabajosRealizados', 'I', 'Inspeccion Visual'),
  ('trabajosRealizados', 'M', 'Medicion de Aislacion'),
  ('trabajosRealizados', 'R', 'Resguardo / Tapado')
on conflict (categoria, valor) do nothing;

insert into public.catalogos (categoria, valor) values
  ('frecuenciasMantenimiento', 'Mensual'),
  ('frecuenciasMantenimiento', 'Trimestral'),
  ('frecuenciasMantenimiento', 'Semestral'),
  ('frecuenciasMantenimiento', 'Anual')
on conflict (categoria, valor) do nothing;

insert into public.catalogos (categoria, valor) values
  ('tiposMantenimiento', 'Preventivo'),
  ('tiposMantenimiento', 'Correctivo')
on conflict (categoria, valor) do nothing;

insert into public.catalogos (categoria, valor) values
  ('estadosBodega', 'Custodia'),
  ('estadosBodega', 'Liberado'),
  ('estadosBodega', 'En proceso')
on conflict (categoria, valor) do nothing;

/*
  Tipos de almacenamiento: antes hardcodeado en
  components/business/ProtocoloDigitalModal.jsx
  (CATEGORIAS_ALMACENAMIENTO).
*/
insert into public.catalogos (categoria, valor) values
  ('tiposAlmacenamiento', 'Almacenamiento en el exterior'),
  ('tiposAlmacenamiento', 'Almacenamiento en exterior, cubierto al aire libre, sobre suelo firme y drenado'),
  ('tiposAlmacenamiento', 'Almacenamiento en el exterior con Heater'),
  ('tiposAlmacenamiento', 'Almacenamiento en interior'),
  ('tiposAlmacenamiento', 'Almacenamiento con clima controlado')
on conflict (categoria, valor) do nothing;

/*
  Semilla inicial de instrumentos ya vistos en protocolos existentes
  (del documento de referencia): punto de partida editable desde
  Administracion > Instrumentos, no una lista cerrada.
*/
insert into public.instrumentos_catalogo (nombre, marca, modelo, numero_serie, numero_certificado, fecha_calibracion) values
  ('Megger', 'HIOKI', 'IR4056', '251197827', 'FT-5666E', '2027-09-30'),
  ('Multitester', 'BOSH', 'Tester GDM600-15', '524002327', 'FT-5669E', '2027-04-24'),
  ('Data Logger', 'TENMARS', 'TM305U', 'TENMARS', null, '2027-04-30')
on conflict (nombre, numero_serie) do nothing;
