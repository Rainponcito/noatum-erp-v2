import { addDaysISO, diffDaysISO } from '@/lib/helpers';

// Rotación real de la bodega: 8x6 (8 días trabajando, 6 descansando),
// jornada 07:00-19:00 — NO es turno día/noche, son dos cuadrillas que se
// turnan qué días trabajan. El día de entrega de turno es COMPARTIDO
// entre ambas: la cuadrilla saliente trabaja esa mañana hasta las 13:00
// (termina ahí su día 8) y la entrante arranca su día 1 a las 13:00 ese
// mismo día calendario — confirmado con el cliente: Turno A arrancó el
// 12 de agosto, entregó el turno el 19 a las 13:00. Si la rotación real
// alguna vez se desincroniza de este cálculo (cambios excepcionales,
// feriados, etc.), hay que avisar para actualizar ANCLA_TURNO_A.
//
// Módulo compartido entre app/api/actividad/ranking/route.js (que
// necesita clasificar CADA evento por turno) y
// app/api/actividad/turno-actual/route.js (que solo necesita el estado
// actual, sin tocar la base de datos) — evita que la misma matemática de
// rotación viva duplicada en dos archivos y se desincronice con el
// tiempo.
export const ANCLA_TURNO_A = '2026-08-12';
export const DIAS_TRABAJO = 8;
export const CICLO_TOTAL = 14; // 8 trabajo + 6 descanso
export const HORA_ENTREGA_TURNO = 13;
// El día 8 de un bloque ES el día 1 del otro (se comparten, no son
// fechas separadas) — por eso el desfase entre anclas es DIAS_TRABAJO-1
// y no DIAS_TRABAJO: Turno B "día 1" cae el 19/8, el mismo día en que
// Turno A tiene su "día 8".
export const ANCLA_TURNO_B = addDaysISO(ANCLA_TURNO_A, DIAS_TRABAJO - 1);

export function diaDeCiclo(fecha, ancla) {
  const diff = diffDaysISO(fecha, ancla);
  return ((diff % CICLO_TOTAL) + CICLO_TOTAL) % CICLO_TOTAL;
}

// A qué cuadrilla le corresponde un evento puntual (fecha + hora). Los
// 12 días "de en medio" de cada bloque son inequívocos; los 2 días de
// entrega de turno por ciclo (el día 8 de un lado = día 1 del otro) se
// resuelven por hora: antes de las 13:00 es la cuadrilla saliente,
// desde las 13:00 la entrante.
export function turnoDeEvento(fecha, hora) {
  const dia = diaDeCiclo(fecha, ANCLA_TURNO_A); // 0 = día 1 de A, 7 = día 8 de A (== día 1 de B)
  const h = Number(String(hora).slice(0, 2));
  if (dia >= 1 && dia <= 6) return 'A'; // días 2-7 de A, sin ambigüedad
  if (dia >= 8 && dia <= 13) return 'B'; // días 2-7 de B, sin ambigüedad
  if (dia === 7) return h < HORA_ENTREGA_TURNO ? 'A' : 'B'; // entrega A -> B
  return h < HORA_ENTREGA_TURNO ? 'B' : 'A'; // dia === 0: entrega B -> A
}

// Para mostrar en pantalla algo como "Turno A · día 3 de 8" o "Turno B ·
// descansa, vuelve en 4 días" — el mismo dato que el cliente ya usa para
// saber si hoy le toca trabajar, expresado en días en vez de en bruto.
export function estadoDeCuadrilla(fecha, ancla) {
  const dia = diaDeCiclo(fecha, ancla);
  if (dia < DIAS_TRABAJO) {
    return { enTurno: true, dia: dia + 1, deDias: DIAS_TRABAJO };
  }
  return { enTurno: false, diasParaVolver: CICLO_TOTAL - dia };
}
