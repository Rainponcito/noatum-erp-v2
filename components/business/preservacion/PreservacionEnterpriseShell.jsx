import React from 'react';
import {
  AlertTriangle, Bell, BookOpen, CalendarClock, CheckCircle2, ClipboardList, FilterX,
  Camera, FileEdit, History, MapPin, PlayCircle, Plus, ShieldCheck, UserRound,
} from 'lucide-react';
import Button from '@/components/ui/Button';
import SearchInput from '@/components/ui/SearchInput';
import Panel from '@/components/ui/Panel';

const KPI_META = [
  { key: 'pendientes', label: 'Preservaciones pendientes', icon: ClipboardList, tone: 'amber' },
  { key: 'hoy', label: 'Realizadas hoy', icon: CheckCircle2, tone: 'emerald' },
  { key: 'vencidas', label: 'Vencidas', icon: AlertTriangle, tone: 'rose' },
  { key: 'riesgo', label: 'En riesgo', icon: Bell, tone: 'amber' },
  { key: 'proximas', label: 'Proximas a ejecutar', icon: CalendarClock, tone: 'blue' },
  { key: 'preservados', label: 'Materiales preservados', icon: ShieldCheck, tone: 'purple' },
];

const QUICK_CLASSES = {
  enProceso: 'bg-blue-500/10 text-blue-500 border border-blue-500/20 shadow-[0_2px_10px_rgba(59,130,246,0.12)]',
  vencidos: 'bg-amber-500/10 text-amber-500 border border-amber-500/20 shadow-[0_2px_10px_rgba(245,158,11,0.12)]',
  protocolos: 'bg-violet-500/10 text-violet-500 border border-violet-500/20 shadow-[0_2px_10px_rgba(139,92,246,0.12)]',
  evidencias: 'bg-rose-500/10 text-rose-500 border border-rose-500/20 shadow-[0_2px_10px_rgba(244,63,94,0.12)]',
  historial: 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shadow-[0_2px_10px_rgba(16,185,129,0.12)]',
};

export function PreservacionEnterpriseHeader({ onNuevaPreservacion, onOpenProtocolos, onOpenVencidos }) {
  const now = new Date();
  const formattedDate = now.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const currentTime = now.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between py-4 border-b border-slate-100 dark:border-slate-800/60 pb-6 w-full">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white font-sans flex items-center gap-1.5">
          Centro de Preservación
          <span className="text-blue-500 animate-pulse">✦</span>
        </h1>
        <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 mt-1">
          Materiales, protocolos y evidencias del flujo de preservación
        </p>
      </div>

      <div className="flex items-center gap-3 self-start md:self-auto w-full md:w-auto">
        <div className="flex items-center gap-3 bg-white dark:bg-[#131b35]/50 border border-slate-200 dark:border-slate-800/80 rounded-xl px-4 py-2 shadow-sm min-h-[44px]">
          <CalendarClock size={18} className="text-blue-500 shrink-0" strokeWidth={2.2} />
          <div className="flex flex-col">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 leading-tight capitalize">{formattedDate}</span>
            <span className="text-[10px] font-mono font-bold text-slate-400 dark:text-slate-500 mt-0.5 leading-tight">{currentTime}</span>
          </div>
        </div>
        <Button type="button" variant="primary" icon={Plus} onClick={onNuevaPreservacion} className="font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-md hover:shadow-blue-500/20 border border-blue-500 transition-all min-h-[44px] px-4 shrink-0">
          Nueva Preservación
        </Button>
      </div>
    </div>
  );
}

export function PreservacionQuickActions({ onNavigate }) {
  const tiles = [
    { key: 'en-proceso', label: 'En proceso', hint: 'Continuar protocolos', icon: PlayCircle, tone: 'enProceso' },
    { key: 'vencidos', label: 'Vencidos', hint: 'Atencion inmediata', icon: AlertTriangle, tone: 'vencidos' },
    { key: 'protocolos', label: 'Protocolos', hint: 'Libro digital', icon: BookOpen, tone: 'protocolos' },
    { key: 'evidencias', label: 'Evidencias', hint: 'Fotos y respaldo', icon: Camera, tone: 'evidencias' },
    { key: 'borradores', label: 'Borradores', hint: 'Trabajo pendiente', icon: FileEdit, tone: 'protocolos' },
    { key: 'historial', label: 'Historial', hint: 'Ver actividad', icon: History, tone: 'historial' },
  ];

  return (
    <Panel title="Accesos rápidos" subtitle="Operaciones directas de preservación" className="shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/40">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button key={tile.key} type="button" onClick={() => onNavigate?.(tile.key)} className="flex flex-col items-center justify-center p-5 rounded-xl border border-slate-200 dark:border-slate-800/80 transition-all text-center cursor-pointer hover:shadow-md hover:-translate-y-1 bg-white dark:bg-[#131b35]/50 hover:bg-[#1a2342]/40">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl mb-3 transition-transform duration-200 ${QUICK_CLASSES[tile.tone]}`}>
                <Icon size={20} strokeWidth={2} />
              </div>
              <p className="w-full truncate text-xs font-bold text-slate-800 dark:text-slate-200 leading-snug">{tile.label}</p>
              <p className="w-full truncate text-[10px] font-semibold text-slate-400 dark:text-slate-500 mt-1 leading-snug">{tile.hint}</p>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

export function PreservacionKpiStrip({ stats = {}, onSelect }) {
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/40 px-4 py-3 shadow-none">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-500">Resumen operativo</p>
          <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">Indicadores clave del filtro actual</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {KPI_META.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => onSelect?.(kpi.key)}
              className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-800/80 dark:bg-[#131b35]/50 dark:hover:bg-[#1a2342]/60"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-violet-500/20 bg-violet-500/10 text-violet-500 shadow-[0_2px_10px_rgba(139,92,246,0.12)]">
                <Icon size={17} strokeWidth={2.2} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-slate-450 dark:text-slate-400">{kpi.label}</span>
                <span className="mt-0.5 block font-mono text-lg font-black tabular-nums text-slate-900 dark:text-white">{stats[kpi.key] ?? 0}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function PreservacionFilterBar({ filters, options = {}, onChange, onClear }) {
  const hasFilters = Object.values(filters || {}).some(Boolean);
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 px-3 py-2 shadow-none">
      <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center w-full">
        <FilterSelect label="Estado" icon={ShieldCheck} value={filters.estado} onChange={(value) => onChange('estado', value)} options={options.estados || []} placeholder="Todos los estados" tone="text-violet-500" />
        <FilterSelect label="Protocolo" icon={ClipboardList} value={filters.protocolo} onChange={(value) => onChange('protocolo', value)} options={options.protocolos || []} placeholder="Todos los protocolos" tone="text-blue-500" />
        <FilterSelect label="Responsable" icon={UserRound} value={filters.responsable} onChange={(value) => onChange('responsable', value)} options={options.responsables || []} placeholder="Todos los responsables" tone="text-blue-500" />
        <FilterSelect label="Ubicacion" icon={MapPin} value={filters.ubicacion} onChange={(value) => onChange('ubicacion', value)} options={options.ubicaciones || []} placeholder="Todas las ubicaciones" tone="text-emerald-500" />
        <div className="min-w-[220px] flex-1 sm:flex-none">
          <SearchInput
            value={filters.query}
            onChange={(e) => onChange('query', e.target.value)}
            onClear={() => onChange('query', '')}
            placeholder="Codigo, TAG, proveedor..."
            inputClassName="normal-case border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 text-xs font-semibold"
          />
        </div>
        <Button type="button" variant="secondary" size="md" icon={FilterX} onClick={onClear} disabled={!hasFilters} className="font-bold shrink-0 border-slate-250 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 text-slate-600 dark:text-slate-350 min-h-[38px]">
          Limpiar filtros
        </Button>
      </div>
    </section>
  );
}

function FilterSelect({ label, icon: Icon, value, onChange, options, placeholder, tone }) {
  return (
    <div className="min-w-[180px] flex-1 sm:flex-none">
      <div className="relative">
        <Icon size={14} className={`absolute left-3 top-1/2 -translate-y-1/2 ${tone}`} />
        <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="pl-9 pr-8 w-full min-h-[38px] text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500/50 appearance-none">
          <option value="" className="dark:bg-slate-950">{placeholder}</option>
          {options.map((o) => <option key={o} value={o} className="dark:bg-slate-950">{o}</option>)}
        </select>
      </div>
    </div>
  );
}

export function PreservacionPowerBiVisuals({ stats = {}, onSelect }) {
  const bars = [
    { key: 'preservados', label: 'Materiales preservados', value: stats.preservados || 0, color: 'bg-blue-700' },
    { key: 'pendientes', label: 'Pendientes', value: stats.pendientes || 0, color: 'bg-[#f2c811]' },
    { key: 'riesgo', label: 'En riesgo', value: stats.riesgo || 0, color: 'bg-amber-500' },
    { key: 'vencidas', label: 'Vencidas', value: stats.vencidas || 0, color: 'bg-rose-600' },
  ];
  const max = Math.max(...bars.map((bar) => Number(bar.value || 0)), 1);
  const total = bars.reduce((sum, bar) => sum + Number(bar.value || 0), 0) || 1;

  return (
    <section className="grid grid-cols-1 gap-3 xl:grid-cols-[1.15fr_0.85fr]">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Visual</p>
            <h3 className="text-base font-black text-slate-950 dark:text-white">Cumplimiento por estado</h3>
          </div>
          <span className="rounded-md bg-[#f2c811] px-2 py-1 text-[10px] font-black uppercase tracking-wide text-slate-950">Live</span>
        </div>
        <div className="space-y-3">
          {bars.map((bar) => {
            const width = `${Math.max(3, Math.round((bar.value / max) * 100))}%`;
            return (
              <button key={bar.key} type="button" onClick={() => onSelect?.(bar.key)} className="group grid w-full grid-cols-[9rem_1fr_3rem] items-center gap-3 text-left focus:outline-none focus:ring-2 focus:ring-[#f2c811]/50">
                <span className="truncate text-xs font-black text-slate-600 group-hover:text-slate-950 dark:text-slate-400 dark:group-hover:text-white">{bar.label}</span>
                <span className="h-6 overflow-hidden rounded-sm bg-slate-100 dark:bg-slate-900">
                  <span className={`block h-full rounded-sm ${bar.color}`} style={{ width }} />
                </span>
                <span className="text-right font-mono text-sm font-black text-slate-950 dark:text-white">{bar.value}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <div className="mb-4">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Donut proxy</p>
          <h3 className="text-base font-black text-slate-950 dark:text-white">Distribucion de carga</h3>
        </div>
        <div className="flex h-full min-h-[122px] flex-col justify-center gap-3">
          <div className="flex h-8 overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
            {bars.map((bar) => (
              <button
                key={bar.key}
                type="button"
                title={`${bar.label}: ${bar.value}`}
                onClick={() => onSelect?.(bar.key)}
                className={`${bar.color} min-w-[4px] transition-opacity hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-white`}
                style={{ width: `${Math.max(2, (bar.value / total) * 100)}%` }}
              />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {bars.map((bar) => (
              <button key={bar.key} type="button" onClick={() => onSelect?.(bar.key)} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-900">
                <span className="inline-flex items-center gap-1.5 truncate"><span className={`h-2.5 w-2.5 rounded-sm ${bar.color}`} />{bar.label}</span>
                <span className="font-mono text-slate-950 dark:text-white">{bar.value}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
