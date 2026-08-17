"use client";

import React from 'react';
import { Wrench, RefreshCw, LogIn, LogOut } from 'lucide-react';

// Pantalla completa de "Sistema en mantenimiento" — la ve todo el mundo
// menos Soporte mientras el modo esté prendido (ver
// supabase/migrations/2026_modo_mantenimiento.sql y app/page.js). El
// backend igual rechaza todas las llamadas por su cuenta (requireRole);
// esta pantalla es solo la cara visible de ese bloqueo.
export default function MantenimientoScreen({ mensaje, onReintentar, onAccesoSoporte, onLogout }) {
  return (
    <div className="fixed inset-0 z-[200] flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400/25 to-amber-500/10 ring-1 ring-inset ring-amber-500/30">
          <Wrench size={36} className="text-amber-600 dark:text-amber-400" />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Sistema en mantenimiento
        </h1>
        <p className="mt-3 text-sm font-semibold leading-relaxed text-slate-600 dark:text-slate-400">
          {mensaje || 'Estamos haciendo mejoras en el sistema. Vuelve a intentar en un rato.'}
        </p>

        <div className="mt-8 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onReintentar}
            className="flex h-11 items-center gap-2 rounded-xl bg-slate-900 dark:bg-white px-6 text-sm font-extrabold text-white dark:text-slate-900 transition hover:opacity-90 cursor-pointer"
          >
            <RefreshCw size={15} />
            <span>Reintentar</span>
          </button>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-bold text-slate-500 dark:text-slate-400 transition hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
            >
              <LogOut size={13} />
              <span>Cerrar sesión</span>
            </button>
          )}

          {onAccesoSoporte && (
            <button
              type="button"
              onClick={onAccesoSoporte}
              className="mt-2 flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-bold text-slate-400 dark:text-slate-500 transition hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
            >
              <LogIn size={13} />
              <span>Acceso Soporte</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
