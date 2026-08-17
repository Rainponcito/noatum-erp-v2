"use client";

import React, { useEffect, useState } from 'react';
import { Wrench, Loader2 } from 'lucide-react';

// Panel de Soporte para prender/apagar el modo mantenimiento (Perfil →
// Mi cuenta). Mientras está prendido, nadie que no sea Soporte puede usar
// el sistema — ver requireRole(), el login y MantenimientoScreen. El
// mensaje es opcional y se muestra tal cual en la pantalla de bloqueo.
export default function MantenimientoCard({ showToast }) {
  const [estado, setEstado] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let cancelado = false;
    fetch('/api/mantenimiento')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelado || !data) return;
        setEstado(data);
        setMensaje(data.mensaje || '');
      })
      .catch(() => {});
    return () => { cancelado = true; };
  }, []);

  const cambiar = async (activo) => {
    setGuardando(true);
    try {
      const res = await fetch('/api/mantenimiento', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activo, mensaje }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo cambiar el modo mantenimiento.');
      setEstado((prev) => ({ ...(prev || {}), activo, mensaje: data.mensaje ?? mensaje }));
      showToast?.(activo
        ? 'Modo mantenimiento ACTIVADO: nadie más puede entrar al sistema.'
        : 'Modo mantenimiento desactivado: el sistema volvió a la normalidad.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setGuardando(false);
    }
  };

  const activo = !!estado?.activo;

  return (
    <div className={`rounded-3xl border p-5 shadow-sm ${activo
      ? 'border-amber-400/50 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10'
      : 'border-slate-200/70 dark:border-slate-800/70 bg-white dark:bg-slate-900/80'}`}
    >
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/25 to-amber-500/10 ring-1 ring-inset ring-amber-500/25">
          <Wrench size={19} className="text-amber-600 dark:text-amber-400" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-slate-900 dark:text-white">Modo mantenimiento</p>
          <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            {activo
              ? 'ACTIVO: nadie más que Soporte puede entrar ni usar el sistema.'
              : 'Al activarlo, todos menos Soporte quedan afuera hasta que lo apagues.'}
          </p>

          <textarea
            value={mensaje}
            onChange={(e) => setMensaje(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Mensaje opcional para mostrar (ej: Volvemos a las 15:00)"
            className="mt-3 w-full rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:border-amber-500/50 focus:outline-none"
          />

          <button
            type="button"
            disabled={guardando || estado === null}
            onClick={() => cambiar(!activo)}
            className={`mt-3 flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-extrabold text-white transition disabled:opacity-50 cursor-pointer ${activo
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-amber-600 hover:bg-amber-700'}`}
          >
            {guardando ? <Loader2 size={14} className="animate-spin" /> : <Wrench size={14} />}
            <span>{activo ? 'Desactivar mantenimiento' : 'Activar mantenimiento'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
