import React from 'react';

const STATUS_STYLES = {
  'Atrasado':     { bg: 'bg-rose-500/10 dark:bg-rose-500/10',     text: 'text-rose-700 dark:text-rose-400',    border: 'border-rose-200 dark:border-rose-500/30',    dot: 'bg-rose-500' },
  'Próximo':      { bg: 'bg-amber-500/10 dark:bg-amber-500/10',   text: 'text-amber-700 dark:text-amber-400',  border: 'border-amber-200 dark:border-amber-500/30',  dot: 'bg-amber-500' },
  'En Plazo':     { bg: 'bg-emerald-500/10 dark:bg-emerald-500/10', text: 'text-emerald-700 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-500/30', dot: 'bg-emerald-500' },
  'Entregado':    { bg: 'bg-slate-500/10 dark:bg-slate-500/10',  text: 'text-slate-700 dark:text-slate-305',  border: 'border-slate-200 dark:border-slate-500/20',  dot: 'bg-slate-400' },
  'Sin registro': { bg: 'bg-sky-500/10 dark:bg-sky-500/10',     text: 'text-sky-700 dark:text-sky-400',    border: 'border-sky-200 dark:border-sky-500/30',    dot: 'bg-sky-500' },
  'No aplica':    { bg: 'bg-slate-100 dark:bg-slate-800/40',   text: 'text-slate-500 dark:text-slate-400',  border: 'border-slate-200 dark:border-slate-700/60',  dot: 'bg-slate-450' },
};

const STOCK_STYLES = {
  'Sin stock':  { bg: 'bg-rose-500/10 dark:bg-rose-500/10',     text: 'text-rose-700 dark:text-rose-400',    border: 'border-rose-200 dark:border-rose-500/30',    dot: 'bg-rose-500' },
  'Crítico':    { bg: 'bg-amber-500/10 dark:bg-amber-500/10',   text: 'text-amber-700 dark:text-amber-400',  border: 'border-amber-200 dark:border-amber-500/30',  dot: 'bg-amber-500' },
  'Disponible': { bg: 'bg-emerald-500/10 dark:bg-emerald-500/10', text: 'text-emerald-700 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-500/30', dot: 'bg-emerald-500' },
};

export default function Badge({ status, type = 'preservation' }) {
  const styles = type === 'stock' ? STOCK_STYLES : STATUS_STYLES;
  const s = styles[status] || styles['Sin registro'] || { bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-200', dot: 'bg-slate-400' };

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${s.bg} ${s.text} ${s.border}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
}
