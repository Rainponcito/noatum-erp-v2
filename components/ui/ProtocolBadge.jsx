import React from 'react';

export const PROTOCOL_CONFIGS = {
  L: { nombre: 'Limpieza', bg: 'bg-sky-100/90 dark:bg-sky-950/40', text: 'text-sky-700 dark:text-sky-400', border: 'border-sky-200 dark:border-sky-900/40' },
  G: { nombre: 'Giro de eje', bg: 'bg-amber-100/70 dark:bg-amber-950/20', text: 'text-amber-700 dark:text-amber-400', border: 'border-amber-200/60 dark:border-amber-900/20' },
  C: { nombre: 'Conexión Heater', bg: 'bg-emerald-100 dark:bg-emerald-950/30', text: 'text-emerald-700 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-900/30' },
  I: { nombre: 'Inspección visual', bg: 'bg-yellow-100 dark:bg-yellow-950/30', text: 'text-yellow-700 dark:text-yellow-400', border: 'border-yellow-250 dark:border-yellow-900/30' },
  M: { nombre: 'Medición de aislación', bg: 'bg-orange-100 dark:bg-orange-950/30', text: 'text-orange-700 dark:text-orange-400', border: 'border-orange-200 dark:border-orange-900/30' },
  R: { nombre: 'Resguardo / Tapado / Rotulado', bg: 'bg-slate-200 dark:bg-slate-800/50', text: 'text-slate-700 dark:text-slate-300', border: 'border-slate-300 dark:border-slate-700' },
};

export default function ProtocolBadge({ codigo, active = true, showName = false, className = '' }) {
  const cfg = PROTOCOL_CONFIGS[codigo] || { nombre: codigo, bg: 'bg-slate-100 dark:bg-slate-900/60', text: 'text-slate-650 dark:text-slate-400', border: 'border-slate-250 dark:border-slate-800' };

  const isSingleLetter = String(codigo).length <= 2;

  return (
    <span
      className={`inline-flex items-center justify-center font-mono font-bold tracking-wide select-none ${
        showName 
          ? 'px-2 py-0.5 text-[11px] rounded-md border gap-1.5' 
          : (isSingleLetter ? 'h-5 w-5 text-[9px] rounded-full border' : 'px-2 py-0.5 text-[10px] rounded-md border font-sans')
      } ${
        active 
          ? `${cfg.bg} ${cfg.text} ${cfg.border}` 
          : 'bg-slate-100/50 dark:bg-slate-900/40 text-slate-455 dark:text-slate-600 border-slate-200 dark:border-slate-800 line-through opacity-40'
      } ${className}`}
      title={cfg.nombre}
    >
      {isSingleLetter && codigo}
      {(!isSingleLetter && !showName) && codigo}
      {showName && <span className="font-sans font-medium text-[10px] uppercase text-slate-500 dark:text-slate-405">{isSingleLetter ? ` ${cfg.nombre}` : codigo}</span>}
    </span>
  );
}
