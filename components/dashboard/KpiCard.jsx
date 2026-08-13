import React, { useEffect, useRef, useState } from 'react';
import { TrendingUp, TrendingDown, Minus, ChevronRight } from 'lucide-react';
import Card from '@/components/ui/Card';

const TONE_CLASSES = {
  emerald: {
    icon: 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shadow-[0_2px_12px_rgba(16,185,129,0.2)]',
    border: 'border-l-4 border-l-emerald-500 kpi-card-emerald',
    sparkline: '#10b981',
    sparklinePath: 'M0 22 C 20 15, 35 25, 55 8 C 75 12, 85 4, 100 1',
    pill: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  },
  rose: {
    icon: 'bg-rose-500/10 text-rose-500 border border-rose-500/20 shadow-[0_2px_12px_rgba(244,63,94,0.2)]',
    border: 'border-l-4 border-l-rose-500 kpi-card-rose',
    sparkline: '#f43f5e',
    sparklinePath: 'M0 8 C 20 12, 40 5, 60 15 C 80 25, 95 18, 100 27',
    pill: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  },
  amber: {
    icon: 'bg-amber-500/10 text-amber-500 border border-amber-500/20 shadow-[0_2px_12px_rgba(245,158,11,0.2)]',
    border: 'border-l-4 border-l-amber-500 kpi-card-amber',
    sparkline: '#f59e0b',
    sparklinePath: 'M0 10 C 20 8, 40 22, 60 18 C 80 28, 90 22, 100 28',
    pill: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  purple: {
    icon: 'bg-violet-500/10 text-violet-500 border border-violet-500/20 shadow-[0_2px_12px_rgba(139,92,246,0.2)]',
    border: 'border-l-4 border-l-violet-500 kpi-card-purple',
    sparkline: '#8b5cf6',
    sparklinePath: 'M0 26 C 15 20, 30 24, 50 12 C 70 8, 85 15, 100 5',
    pill: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  },
  blue: {
    icon: 'bg-blue-500/10 text-blue-500 border border-blue-500/20 shadow-[0_2px_12px_rgba(59,130,246,0.2)]',
    border: 'border-l-4 border-l-blue-500 kpi-card-blue',
    sparkline: '#3b82f6',
    sparklinePath: 'M0 25 C 20 18, 40 28, 60 10 C 80 5, 90 12, 100 2',
    pill: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  },
};

function DeltaBadge({ delta, pill }) {
  if (!delta) return null;
  const { pct, direction } = delta;
  if (direction === 'flat' || pct === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800/60 px-1.5 py-0.5 text-[10px] font-bold text-slate-450 dark:text-slate-500">
        <Minus size={10} strokeWidth={3} /> sin cambios
      </span>
    );
  }
  const isUp = direction === 'up';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${isUp ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'}`}>
      {isUp ? <TrendingUp size={10} strokeWidth={3} /> : <TrendingDown size={10} strokeWidth={3} />}
      {isUp ? '+' : ''}{Math.abs(pct).toFixed(1)}%
    </span>
  );
}

// Cuenta ascendente sutil cuando el valor es un número entero — si viene
// texto ("—", algo con letras) o decimales, se muestra directo sin animar,
// para no arriesgar un salto de formato raro sobre un valor no numérico.
function useCountUp(value, durationMs = 600) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(0);
  const isPlainInt = typeof value === 'number' && Number.isInteger(value);

  useEffect(() => {
    if (!isPlainInt) {
      setDisplay(value);
      return undefined;
    }
    const from = fromRef.current;
    const to = value;
    if (from === to) return undefined;
    const start = performance.now();
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = to;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, isPlainInt, durationMs]);

  return isPlainInt ? display.toLocaleString('es-CL') : value;
}

export default function KpiCard({
  label,
  value,
  suffix,
  secondaryLabel,
  icon: Icon,
  tone = 'blue',
  delta,
  onClick,
  ariaLabel,
}) {
  const interactive = typeof onClick === 'function';
  const toneData = TONE_CLASSES[tone] || TONE_CLASSES.blue;
  const displayValue = useCountUp(value);
  const gradientId = `kpi-sparkline-${tone}`;

  return (
    <Card
      hoverable={interactive}
      onClick={interactive ? onClick : undefined}
      aria-label={ariaLabel || (interactive ? `Ver detalle de ${label}` : undefined)}
      padding="p-4"
      rounded="rounded-xl"
      shadow="shadow-none"
      className={`dashboard-card-premium group relative flex flex-col justify-between h-full w-full select-none overflow-hidden ${toneData.border}`}
    >
      <div className="flex items-center gap-3.5 w-full">
        {Icon && (
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-all duration-300 group-hover:scale-110 group-hover:rotate-3 ${toneData.icon}`}>
            <Icon size={22} strokeWidth={2} />
          </div>
        )}
        <div className="min-w-0 flex-1 flex flex-col">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-400 leading-tight">
            {label}
          </span>
          <p className="font-mono text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white tracking-tight leading-none mt-1 truncate">
            {displayValue}
            {suffix && (
              <span className="text-xs font-semibold text-slate-400 dark:text-slate-550 font-sans ml-1">
                {suffix}
              </span>
            )}
          </p>
        </div>
        {interactive && (
          <ChevronRight
            size={16}
            className="shrink-0 text-slate-300 dark:text-slate-600 opacity-0 -translate-x-1 transition-all duration-300 group-hover:opacity-100 group-hover:translate-x-0"
          />
        )}
      </div>

      <div className="w-full h-9 mt-4 overflow-hidden">
        <svg className="w-full h-full" viewBox="0 0 100 30" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={toneData.sparkline} stopOpacity="0.35" />
              <stop offset="100%" stopColor={toneData.sparkline} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${toneData.sparklinePath} L100 30 L0 30 Z`} fill={`url(#${gradientId})`} stroke="none" />
          <path
            className="kpi-sparkline-draw"
            d={toneData.sparklinePath}
            pathLength="1"
            stroke={toneData.sparkline}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className="mt-3 flex flex-col items-start gap-1.5 w-full border-t border-slate-100/50 dark:border-slate-800/30 pt-2.5">
        {delta ? (
          <DeltaBadge delta={delta} pill={toneData.pill} />
        ) : (
          <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${toneData.pill}`}>
            <TrendingUp size={10} strokeWidth={3} /> +2.4%
          </span>
        )}
        {secondaryLabel && (
          <p className="text-[10px] font-medium text-slate-400 dark:text-slate-500 truncate">
            {secondaryLabel}
          </p>
        )}
      </div>
    </Card>
  );
}
