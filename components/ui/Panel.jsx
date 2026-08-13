import React from 'react';

export default function Panel({ title, subtitle, actions, children, className = '' }) {
  return (
    <div className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 shadow-premium ${className}`}>
      <div className="flex items-center justify-between mb-4 gap-3">
        <div className="min-w-0">
          {title && (
            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wide truncate">
              {title}
            </h3>
          )}
          {subtitle && (
            <p className="text-xs font-semibold text-slate-550 dark:text-slate-450 mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      <div>
        {children}
      </div>
    </div>
  );
}