import React from 'react';

// "Turno A/B" son dos cuadrillas que rotan 8 días trabajando / 6
// descansando (jornada 07:00-19:00) — no es turno día/noche, ver
// lib/turnoRotacion.js. Mismo estilo que el resto de "chips" de estado
// del header (conexión/presencia, ver Header.jsx: syncIndicator) —
// border-2 + fondo teñido + texto en negrita, no un chip plano aparte
// con su propio lenguaje visual.
//
// Sin contenedor propio a propósito: devuelve los 2 chips sueltos (un
// Fragment) para que quien lo use decida el layout — en el header van
// en fila (desktop, hay lugar de sobra); en el popover mobile van
// apilados en columna. Ponerle acá un `flex`/`gap` fijo + que el que
// llama agregue el suyo por className terminaba en dos utilities
// distintas para lo mismo compitiendo en el CSS generado (mismo
// problema ya documentado en Card.jsx).
const SEGMENTOS = [
  { code: 'A', tone: 'border-amber-500 bg-amber-100 dark:bg-slate-900 text-amber-800 dark:text-amber-500', dot: 'bg-amber-600 dark:bg-amber-500' },
  { code: 'B', tone: 'border-indigo-500 bg-indigo-100 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300', dot: 'bg-indigo-600 dark:bg-indigo-400' },
];

function textoEstado(estado) {
  if (!estado) return '…';
  return estado.enTurno ? `Día ${estado.dia}/${estado.deDias}` : 'Descansa';
}

export default function TurnoBadge({ turno }) {
  if (!turno) return null;
  return (
    <>
      {SEGMENTOS.map((s) => {
        const estado = turno[s.code];
        return (
          <div
            key={s.code}
            title="Estado de la rotación de turnos 8x6"
            className={`flex items-center gap-2 rounded-md border-2 px-3 py-1.5 text-xs font-bold ${s.tone}`}
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${s.dot}`} />
            <span>Turno {s.code} · {textoEstado(estado)}</span>
          </div>
        );
      })}
    </>
  );
}
