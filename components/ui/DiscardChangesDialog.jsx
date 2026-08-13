import React from 'react';
import { AlertTriangle } from 'lucide-react';
import Button from './Button';

// Confirmación única de "salir sin guardar", usada por Modal (cierre con X,
// clic afuera o Escape) y por BackButton. No se construye sobre Modal.jsx
// a propósito — Modal es quien la usa, así que depender de Modal crearía un
// ciclo de imports — por eso es un overlay propio y liviano en vez de un
// modal distinto por pantalla.
export default function DiscardChangesDialog({ open, onConfirm, onCancel }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/80 p-4 animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-premium-xl p-5 space-y-4 animate-scale-in">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-3.5">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Hay cambios sin guardar. ¿Deseas salir de todas formas?</p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Seguir editando</Button>
          <Button type="button" variant="warning" size="sm" onClick={onConfirm}>Salir sin guardar</Button>
        </div>
      </div>
    </div>
  );
}
