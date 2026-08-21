import { addDaysISO, diffDaysISO } from '@/lib/helpers';

// rotación 8x6, jornada 07:00-19:00. NO es día/noche, son dos cuadrillas que
// se turnan qué días trabajan. El día de entrega es compartido: la saliente
// trabaja hasta las 13:00 (su día 8) y ahí mismo arranca el día 1 de la entrante.
// confirmado con el cliente: Turno A arrancó 12/8, entregó el 19 a las 13:00.
// si la rotación real se desincroniza (feriados, cambios excepcionales) hay
// que avisar para actualizar ANCLA_TURNO_A.
//
// compartido entre ranking/route.js y turno-actual/route.js para no duplicar la matemática
export const ANCLA_TURNO_A = '2026-08-12';
export const DIAS_TRABAJO = 8;
export const CICLO_TOTAL = 14; // 8 trabajo + 6 descanso
export const HORA_ENTREGA_TURNO = 13;
// desfase DIAS_TRABAJO-1, no DIAS_TRABAJO: el día 8 de un bloque ES el día 1
// del otro (B "día 1" cae el 19/8, mismo día del "día 8" de A)
export const ANCLA_TURNO_B = addDaysISO(ANCLA_TURNO_A, DIAS_TRABAJO - 1);

export function diaDeCiclo(fecha, ancla) {
  const diff = diffDaysISO(fecha, ancla);
  return ((diff % CICLO_TOTAL) + CICLO_TOTAL) % CICLO_TOTAL;
}

// los 2 días de entrega por ciclo se resuelven por hora: antes de las 13:00
// es la saliente, desde las 13:00 la entrante
export function turnoDeEvento(fecha, hora) {
  const dia = diaDeCiclo(fecha, ANCLA_TURNO_A); // 0 = día 1 de A, 7 = día 8 de A (== día 1 de B)
  const h = Number(String(hora).slice(0, 2));
  if (dia >= 1 && dia <= 6) return 'A'; // días 2-7 de A, sin ambigüedad
  if (dia >= 8 && dia <= 13) return 'B'; // días 2-7 de B, sin ambigüedad
  if (dia === 7) return h < HORA_ENTREGA_TURNO ? 'A' : 'B'; // entrega A -> B
  return h < HORA_ENTREGA_TURNO ? 'B' : 'A'; // dia === 0: entrega B -> A
}

// para mostrar "Turno A · día 3 de 8" o "descansa, vuelve en 4 días"
export function estadoDeCuadrilla(fecha, ancla) {
  const dia = diaDeCiclo(fecha, ancla);
  if (dia < DIAS_TRABAJO) {
    return { enTurno: true, dia: dia + 1, deDias: DIAS_TRABAJO };
  }
  return { enTurno: false, diasParaVolver: CICLO_TOTAL - dia };
}
