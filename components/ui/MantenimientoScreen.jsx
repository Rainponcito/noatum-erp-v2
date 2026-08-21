"use client";

import React, { useRef } from 'react';
import { Wrench, Cog, RefreshCw, LogOut } from 'lucide-react';

// la ve todo el mundo menos Soporte mientras el modo esté prendido (ver
// app/page.js). el backend igual rechaza todo por su cuenta (requireRole),
// esto es solo la cara visible.
export default function MantenimientoScreen({ mensaje, onReintentar, onAccesoSoporte, onLogout }) {
  // 5 toques en el ícono de la llave abren el login (sin botón visible a propósito)
  const toquesRef = useRef(0);
  const manejarToqueIcono = () => {
    if (!onAccesoSoporte) return;
    toquesRef.current += 1;
    if (toquesRef.current >= 5) {
      toquesRef.current = 0;
      onAccesoSoporte();
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 dark:bg-slate-950 p-6">
      <style>{`
        @keyframes mant-girar { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes mant-girar-reves { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }
        @keyframes mant-martillar {
          0%, 100% { transform: rotate(-14deg); }
          50% { transform: rotate(14deg); }
        }
        @keyframes mant-flotar {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-8px); }
        }
      `}</style>

      {/* fondo "respirando", acentos ámbar/índigo */}
      <div className="pointer-events-none absolute -top-28 -left-28 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl animate-pulse" />
      <div className="pointer-events-none absolute -bottom-28 -right-28 h-80 w-80 rounded-full bg-indigo-500/15 blur-3xl animate-pulse [animation-delay:1.2s]" />

      <div className="w-full max-w-md text-center animate-fade-in">
        <div
          onClick={manejarToqueIcono}
          className="relative mx-auto mb-7 flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400/25 to-amber-500/10 ring-1 ring-inset ring-amber-500/30 shadow-lg shadow-amber-500/10 select-none"
          style={{ animation: 'mant-flotar 3.5s ease-in-out infinite' }}
        >
          <Wrench
            size={40}
            className="text-amber-600 dark:text-amber-400"
            style={{ animation: 'mant-martillar 1.6s ease-in-out infinite', transformOrigin: '25% 75%' }}
          />
          <Cog
            size={26}
            className="absolute -right-2.5 -top-2.5 text-indigo-400 dark:text-indigo-400"
            style={{ animation: 'mant-girar 6s linear infinite' }}
          />
          <Cog
            size={18}
            className="absolute -left-2 -bottom-2 text-slate-400 dark:text-slate-500"
            style={{ animation: 'mant-girar-reves 4s linear infinite' }}
          />
        </div>

        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Sistema en mantenimiento
        </h1>
        <p className="mt-3 text-sm font-semibold leading-relaxed text-slate-600 dark:text-slate-400">
          {mensaje || 'Estamos haciendo mejoras en el sistema. Vuelve a intentar en un rato.'}
        </p>

        {/* puntos rebotando, mismo lenguaje de "cargando" del resto de la app */}
        <div className="mt-5 flex items-center justify-center gap-1.5">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-2 w-2 rounded-full bg-amber-500/70 animate-bounce"
              style={{ animationDelay: `${i * 0.18}s` }}
            />
          ))}
        </div>

        <div className="mt-8 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onReintentar}
            className="flex h-11 items-center gap-2 rounded-xl bg-slate-900 dark:bg-white px-6 text-sm font-extrabold text-white dark:text-slate-900 transition hover:opacity-90 hover:scale-[1.02] active:scale-95 cursor-pointer"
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
        </div>
      </div>
    </div>
  );
}
