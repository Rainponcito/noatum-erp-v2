import React from 'react';
import { PROTOCOL_CONFIGS } from './ProtocolBadge';

export default function MultiActividades({ value = [], onChange, error }) {
  function toggle(codigo) {
    const next = value.includes(codigo) 
      ? value.filter((c) => c !== codigo) 
      : [...value, codigo];
    onChange(next);
  }

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries(PROTOCOL_CONFIGS).map(([codigo, cfg]) => {
          const active = value.includes(codigo);
          return (
            <button
              key={codigo}
              type="button"
              onClick={() => toggle(codigo)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all duration-150 select-none ${
                active 
                  ? `${cfg.bg} ${cfg.text} ${cfg.border} ring-2 ring-blue-500/10` 
                  : 'border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/40 text-slate-650 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tracking-wide font-mono ${
                active 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
              }`}>
                {codigo}
              </span>
              <span className="truncate">{cfg.nombre}</span>
            </button>
          );
        })}
      </div>
      {error && <span className="mt-1 block text-xs font-medium text-rose-500 dark:text-rose-450">{error}</span>}
    </div>
  );
}
