import React from 'react';

export default function EmptyState({ icon: Icon, title, subtitle }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800/80 py-16 px-4 text-center bg-slate-50 dark:bg-slate-900/40 select-none">
      {Icon && <Icon size={32} className="mb-3.5 text-slate-400 dark:text-slate-600 animate-pulse-soft" />}
      <p className="text-sm font-bold text-slate-600 dark:text-slate-350">{title}</p>
      {subtitle && <p className="mt-1.5 max-w-md text-xs text-slate-450 dark:text-slate-500 leading-relaxed font-sans">{subtitle}</p>}
    </div>
  );
}
