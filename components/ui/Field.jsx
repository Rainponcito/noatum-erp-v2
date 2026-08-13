import React from 'react';

export default function Field({ label, required, error, hint, children, name }) {
  return (
    <label className="block space-y-1.5" data-field={name}>
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 select-none">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}{required && <span className="text-red-500"> *</span>}
        </span>
        {hint && <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">{hint}</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs font-medium text-rose-500 dark:text-rose-400 animate-fade-in">{error}</span>}
    </label>
  );
}
