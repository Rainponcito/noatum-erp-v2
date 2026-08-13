import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

export default function AssistantWarningsPanel({ warnings = [] }) {
  if (!warnings.length) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
        <CheckCircle2 size={15} /> Sin advertencias críticas del análisis.
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-300">
        <AlertTriangle size={15} /> Advertencias para revisar
      </div>
      {warnings.map((warning, idx) => (
        <p key={idx} className="text-xs font-semibold text-amber-800 dark:text-amber-200">{warning.message || warning}</p>
      ))}
    </div>
  );
}
