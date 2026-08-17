-- Histórico mensual de Avance por Turno (marzo-agosto 2026), calculado a
-- partir de la planilla "Bodega_HR_KPI_Turnos.xlsm" que se venía llevando
-- en paralelo — NO son movimientos reales de items/movimientos (esa tabla
-- vive aparte a propósito, para no tocar el stock/materiales en vivo con
-- una carga masiva de datos históricos). Solo alimenta la sección
-- "Histórico mensual" de Avance por Turno (ver
-- app/api/actividad/historico-mensual/route.js).
--
-- Los números de cada fila se sacaron agrupando por mes y por turno las
-- columnas "TURNO (RECEP.)" / "TURNO (CHEQ.)" de la hoja "Entrada" y
-- "TURNO (POR FECHA)" de la hoja "Salida" del Excel — ya calculadas ahí
-- con el mismo criterio de rotación 8x6 que usa la app (confirmado contra
-- el calendario real del cliente: coincide exacto).
--
-- Los CONTEOS (recepciones/chequeos/despachos) son POR GUÍA, no por línea
-- de material — pedido expreso: una guía con 40 ítems cuenta 1, no 40.
-- Entrada trae eso resuelto en sus columnas "GUÍA RECEP. ÚNICA" / "GUÍA
-- CHEQ. ÚNICA" (marcan una sola fila por guía); en Salida se cuentan los
-- "PT NUMBER" distintos (todas las líneas de un despacho comparten el
-- mismo). Las CANTIDADES sí siguen siendo la suma de unidades de todas
-- las líneas ("CANT. (NÚM.)"), igual que antes y que la hoja KPI.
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
  ('2026-03', 'A',  13,    64.0,   12,    103.0,    1,    34.0),
  ('2026-03', 'B',   6,   116.0,    7,     76.0,    6,   278.0),
  ('2026-04', 'A', 138, 47315.6,  115,  54282.0,   28, 49815.6),
  ('2026-04', 'B', 123, 11694.0,  144,   4725.6,    5,  3034.0),
  ('2026-05', 'A', 204,  5406.5,  197,  26482.2,   35,  1849.0),
  ('2026-05', 'B', 159, 26034.4,  166,   4959.7,   14,  2011.0),
  ('2026-06', 'A',  57,  2364.0,   83,   2512.0,   72,  4905.5),
  ('2026-06', 'B',  84, 11177.0,   59,  11030.0,   34,  4886.0),
  ('2026-07', 'A',  79, 32339.0,   78,  47223.6,  106, 18325.8),
  ('2026-07', 'B',  43, 85780.2,   41,  70881.6,  102, 16176.8),
  ('2026-08', 'A',  13,  4599.6,   13,   4599.6,   25,  6571.0),
  ('2026-08', 'B',  15, 26698.0,   15,  26698.0,    0,     0.0)
on conflict (mes, turno) do update set
  recepciones          = excluded.recepciones,
  cantidad_recibida    = excluded.cantidad_recibida,
  chequeos              = excluded.chequeos,
  cantidad_chequeada    = excluded.cantidad_chequeada,
  despachos             = excluded.despachos,
  cantidad_despachada   = excluded.cantidad_despachada;
