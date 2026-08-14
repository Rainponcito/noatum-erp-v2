import React from 'react';

// "Turno A/B" son dos cuadrillas que rotan 8 días trabajando / 6
// descansando (jornada 07:00-19:00) — no es turno día/noche, ver
// lib/turnoRotacion.js. Mismo componente usado en el Header (siempre
// visible) y donde más haga falta. Estilo plano y sobrio a propósito
// (sin degradés ni íconos circulares "de avatar") — la primera versión
// con círculos en degradé se leía más como una insignia de juego que
// como un dato de un ERP.
const SEGMENTOS = [
  { code: 'A', color: 'bg-amber-500' },
  { code: 'B', color: 'bg-indigo-500' },
];

function textoEstado(estado) {
  if (!estado) return '…';
  return estado.enTurno ? `Día ${estado.dia}/${estado.deDias}` : 'Descansa';
}

export default function TurnoBadge({ turno, className = '' }) {
  if (!turno) return null;
  return (
    <div
      title="Estado de la rotación de turnos 8x6"
      className={`flex items-center divide-x divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] font-semibold ${className}`}
    >
      {SEGMENTOS.map((s) => {
        const estado = turno[s.code];
        return (
          <div key={s.code} className="flex items-center gap-2 px-3 py-1.5">
            <span className={`h-2 w-2 shrink-0 rounded-sm ${s.color}`} />
            <span className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-450">Turno {s.code}</span>
            <span className="text-slate-700 dark:text-slate-300">{textoEstado(estado)}</span>
          </div>
        );
      })}
    </div>
  );
}
