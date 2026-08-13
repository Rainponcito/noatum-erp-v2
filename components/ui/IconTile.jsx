import React from 'react';

// Tinted square icon tile — el mismo patrón que ya usaba KpiCard, ahora
// formalizado como pieza compartida para que KPIs, tarjetas de material y
// bloques de resumen usen exactamente el mismo lenguaje visual.
const TONES = {
  blue: 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300',
  emerald: 'bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300',
  amber: 'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300',
  rose: 'bg-rose-100 dark:bg-rose-900 text-rose-700 dark:text-rose-300',
  sky: 'bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300',
  slate: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
};

const SIZES = {
  sm: { box: 'h-8 w-8 rounded-md', icon: 16 },
  md: { box: 'h-10 w-10 rounded-lg', icon: 18 },
  lg: { box: 'h-12 w-12 rounded-xl', icon: 22 },
};

export default function IconTile({ icon: Icon, tone = 'blue', size = 'md', className = '' }) {
  const toneClass = TONES[tone] || TONES.blue;
  const { box, icon } = SIZES[size] || SIZES.md;

  return (
    <div className={`flex shrink-0 items-center justify-center ${box} ${toneClass} ${className}`}>
      {Icon && <Icon size={icon} strokeWidth={2.5} />}
    </div>
  );
}
