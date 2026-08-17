-- Histórico mensual de Avance por Turno (marzo-agosto 2026), calculado a
-- partir de la planilla "Bodega_HR_KPI_Turnos.xlsm" que se venía llevando
-- en paralelo — NO son movimientos reales de items/movimientos (esa tabla
-- vive aparte a propósito, para no tocar el stock/materiales en vivo con
-- una carga masiva de datos históricos). Solo alimenta la sección
-- "Histórico mensual" de Avance por Turno (ver
-- app/api/actividad/historico-mensual/route.js).
--
-- Los números de cada fila se sacaron sumando, por mes y por turno, las
-- columnas "TURNO (RECEP.)" / "TURNO (CHEQ.)" de la hoja "Entrada" y
-- "TURNO (POR FECHA)" de la hoja "Salida" del Excel — ya calculadas ahí
-- con el mismo criterio de rotación 8x6 que usa la app (confirmado contra
-- el calendario real del cliente: coincide exacto). Los totales de cada
-- columna suman lo mismo que la hoja "KPI Turnos" del archivo original.
--
-- NO aplicada automáticamente: ejecutar manualmente en Supabase (SQL
-- Editor). Seguro de volver a correr (unique + on conflict do update).
create table if not exists public.avance_turno_historico_mensual (
  id                   uuid primary key default gen_random_uuid(),
  mes                  text not null,          -- 'YYYY-MM'
  turno                text not null check (turno in ('A','B')),
  recepciones          integer not null default 0,
  cantidad_recibida    numeric not null default 0,
  chequeos             integer not null default 0,
  cantidad_chequeada   numeric not null default 0,
  despachos            integer not null default 0,
  cantidad_despachada  numeric not null default 0,
  created_at           timestamptz not null default now(),
  unique (mes, turno)
);

alter table public.avance_turno_historico_mensual enable row level security;
-- Sin policies a propósito, mismo criterio que el resto de la base: solo
-- se accede vía service_role desde el backend.

comment on table public.avance_turno_historico_mensual is
  'Resumen mensual (recepciones/chequeos/despachos, cantidad y cantidad real) por turno, marzo-agosto 2026, importado una sola vez desde Bodega_HR_KPI_Turnos.xlsm. Referencia histórica — nunca se actualiza sola, a diferencia de los movimientos en vivo.';

insert into public.avance_turno_historico_mensual
  (mes, turno, recepciones, cantidad_recibida, chequeos, cantidad_chequeada, despachos, cantidad_despachada)
values
  ('2026-03', 'A',   13,    64.0,    12,    103.0,     1,    34.0),
  ('2026-03', 'B',    7,   116.0,     8,     76.0,     8,   278.0),
  ('2026-04', 'A', 1094, 47315.6,  1012,  54282.0,    63, 49815.6),
  ('2026-04', 'B',  230, 11694.0,   310,   4725.6,    21,  3034.0),
  ('2026-05', 'A',  439,  5406.5,   399,  26482.2,   121,  1849.0),
  ('2026-05', 'B',  621, 26034.4,   662,   4959.7,   130,  2011.0),
  ('2026-06', 'A',   64,  2364.0,   114,   2512.0,   160,  4905.5),
  ('2026-06', 'B',  438, 11177.0,   389,  11030.0,   104,  4886.0),
  ('2026-07', 'A',   81, 32339.0,    78,  47223.6,   520, 18325.8),
  ('2026-07', 'B',  326, 85780.2,   324,  70881.6,   281, 16176.8),
  ('2026-08', 'A',   13,  4599.6,    13,   4599.6,   112,  6571.0),
  ('2026-08', 'B',  156, 26698.0,   156,  26698.0,     0,     0.0)
on conflict (mes, turno) do update set
  recepciones          = excluded.recepciones,
  cantidad_recibida    = excluded.cantidad_recibida,
  chequeos              = excluded.chequeos,
  cantidad_chequeada    = excluded.cantidad_chequeada,
  despachos             = excluded.despachos,
  cantidad_despachada   = excluded.cantidad_despachada;
