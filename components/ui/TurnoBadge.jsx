import React from 'react';
import { CircleDot } from 'lucide-react';

// "Turno A/B" son dos cuadrillas que rotan 8 días trabajando / 6
// descansando (jornada 07:00-19:00) — no es turno día/noche, ver
// lib/turnoRotacion.js. Mismo componente usado en el Header (siempre
// visible) y donde más haga falta — antes cada pantalla tenía su propia
// versión chica de esto, duplicada y con estilo mínimo.
const SEGMENTOS = [
  { code: 'A', ring: 'from-amber-400 to-amber-600', tint: 'bg-amber-500/10 dark:bg-amber-500/[0.08]', text: 'text-amber-700 dark:text-amber-400', dot: 'bg-amber-500' },
  { code: 'B', ring: 'from-indigo-400 to-indigo-600', tint: 'bg-indigo-500/10 dark:bg-indigo-500/[0.08]', text: 'text-indigo-700 dark:text-indigo-400', dot: 'bg-indigo-500' },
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
      className={`flex overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm ${className}`}
    >
      {SEGMENTOS.map((s, i) => {
        const estado = turno[s.code];
        return (
          <div
            key={s.code}
            className={`flex items-center gap-2 px-3 py-1.5 ${s.tint} ${i === 0 ? 'border-r border-slate-200/80 dark:border-slate-800' : ''}`}
          >
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${s.ring} text-[10px] font-black text-white shadow-sm`}>
              {s.code}
            </span>
            <div className="flex items-center gap-1 leading-none">
              {estado?.enTurno && <CircleDot size={9} className={`${s.text} shrink-0`} />}
              <p className={`text-[10px] font-extrabold uppercase tracking-wide ${s.text}`}>{textoEstado(estado)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
