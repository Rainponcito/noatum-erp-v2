'use client';
import React from 'react';
import { Satellite } from 'lucide-react';
import { useLiveLocation } from '@/lib/context/LiveLocationContext';

const STALE_MS = 5 * 60 * 1000;

// Franja compacta de "en qué patio estás", pensada para pantallas de
// trabajo (Recepción, Chequeo, Despacho, Cambio de ubicación) — no
// reemplaza el Mapa de Bodega, solo da el mismo dato sin salir de la
// pantalla donde ya se está trabajando. Usa el mismo GPS en vivo
// (LiveLocationContext) que el mapa, así que activar/detener acá o
// allá es la misma sesión de rastreo.
export default function LiveLocationBadge({ showToast, className = '' }) {
  const { gpsActive, toggleGps, transform, myZone, myZoneSource, myZoneUpdatedAt } = useLiveLocation();

  const stale = !myZoneUpdatedAt || Date.now() - myZoneUpdatedAt > STALE_MS;
  const state = !myZone ? 'none' : gpsActive && !stale ? 'live' : 'stale';

  const toneClasses = {
    live: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300',
    stale: 'bg-amber-50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-500/30 text-amber-700 dark:text-amber-300',
    none: 'bg-slate-50 dark:bg-slate-900/40 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400',
  }[state];

  const dotClasses = {
    live: 'bg-emerald-500 animate-pulse',
    stale: 'bg-amber-500',
    none: 'bg-slate-400',
  }[state];

  const label = !myZone
    ? 'Ubicación no confirmada'
    : state === 'live'
      ? `Estás en ${myZone}`
      : `Última ubicación: ${myZone}${myZoneSource === 'manual' ? ' (marcada a mano)' : ''}`;

  return (
    <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${toneClasses} ${className}`}>
      <span className={`h-2 w-2 rounded-full shrink-0 ${dotClasses}`} />
      <span className="flex-1 truncate">{label}</span>
      <button
        type="button"
        disabled={!transform}
        title={!transform ? 'Falta calibrar el GPS en el Mapa de Bodega' : undefined}
        onClick={() => toggleGps((msg) => showToast?.(msg, 'error'))}
        className="flex items-center gap-1 shrink-0 rounded-lg border border-current/30 px-2 py-1 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        <Satellite size={12} />
        {gpsActive ? 'Detener GPS' : 'Activar GPS'}
      </button>
    </div>
  );
}
