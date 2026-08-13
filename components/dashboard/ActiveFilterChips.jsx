import React from 'react';
import { X } from 'lucide-react';

export default function ActiveFilterChips({ chips = [], onClearAll }) {
  if (!chips.length) return null;

  return (
    <div className="flex flex-wrap items-center gap-2" role="list" aria-label="Filtros activos">
      {chips.map((chip) => (
        <span
          key={chip.key}
          role="listitem"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-900/30 pl-2.5 pr-1 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-350"
        >
          <span>{chip.label}</span>
          <button
            type="button"
            onClick={chip.onRemove}
            aria-label={`Quitar filtro ${chip.label}`}
            className="flex h-4 w-4 items-center justify-center rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={10} strokeWidth={2.5} />
          </button>
        </span>
      ))}
      {chips.length > 1 && (
        <button
          type="button"
          onClick={onClearAll}
          className="text-xs font-bold text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer ml-1"
        >
          Limpiar todo
        </button>
      )}
    </div>
  );
}

