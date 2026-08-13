import React, { useState } from 'react';
import { 
  SlidersHorizontal, 
  X, 
  User, 
  MapPin, 
  ArrowLeftRight, 
  ShieldCheck, 
  Calendar, 
  Trash2 
} from 'lucide-react';
import Select from '@/components/ui/Select';
import TextInput from '@/components/ui/TextInput';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';

const PERIODS = [
  { key: 'day', label: 'Hoy' },
  { key: 'week', label: 'Esta semana' },
  { key: 'month', label: 'Últimos 30 días' },
  { key: 'custom', label: 'Rango personalizado' },
];

const TIPO_MOVIMIENTO_OPTIONS = ['Entrada', 'Salida'];

function FilterControls({ filters, onChange, proveedorOptions, ubicacionOptions, estadoOptions }) {
  return (
    <div className="flex flex-1 flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end w-full">
      
      {/* Selector de Período como Dropdown Unificado */}
      <div className="min-w-[180px] flex-1 sm:flex-none">
        <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-500">Período</span>
        <div className="relative">
          <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-500 dark:text-blue-400" />
          <select
            value={filters.period}
            onChange={(e) => onChange('period', e.target.value)}
            className="pl-9 pr-8 w-full min-h-[38px] text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500/50 appearance-none"
          >
            {PERIODS.map((p) => (
              <option key={p.key} value={p.key} className="dark:bg-slate-950">{p.label}</option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
            <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
          </div>
        </div>
      </div>

      {filters.period === 'custom' && (
        <>
          <div className="min-w-[145px] flex-1 sm:flex-none">
            <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-500">Desde</span>
            <div className="relative">
              <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-455 dark:text-slate-500" />
              <TextInput
                type="date"
                value={filters.dateFrom || ''}
                onChange={(e) => onChange('dateFrom', e.target.value || null)}
                className="pl-9 normal-case border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 text-xs font-semibold"
              />
            </div>
          </div>
          <div className="min-w-[145px] flex-1 sm:flex-none">
            <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-500">Hasta</span>
            <div className="relative">
              <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-455 dark:text-slate-500" />
              <TextInput
                type="date"
                value={filters.dateTo || ''}
                onChange={(e) => onChange('dateTo', e.target.value || null)}
                className="pl-9 normal-case border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 text-xs font-semibold"
              />
            </div>
          </div>
        </>
      )}

      {/* Proveedor */}
      <div className="min-w-[180px] flex-1 sm:flex-none">
        <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-500">Proveedor</span>
        <div className="relative">
          <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-500 dark:text-blue-400" />
          <select
            value={filters.proveedor}
            onChange={(e) => onChange('proveedor', e.target.value)}
            className="pl-9 pr-8 w-full min-h-[38px] text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500/50 appearance-none"
          >
            <option value="" className="dark:bg-slate-950">Todos los proveedores</option>
            {proveedorOptions.map((o) => (
              <option key={o} value={o} className="dark:bg-slate-950">{o}</option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
            <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
          </div>
        </div>
      </div>

      {/* Ubicación */}
      <div className="min-w-[180px] flex-1 sm:flex-none">
        <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-500">Ubicación</span>
        <div className="relative">
          <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500 dark:text-emerald-400" />
          <select
            value={filters.ubicacion}
            onChange={(e) => onChange('ubicacion', e.target.value)}
            className="pl-9 pr-8 w-full min-h-[38px] text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500/50 appearance-none"
          >
            <option value="" className="dark:bg-slate-950">Todas las ubicaciones</option>
            {ubicacionOptions.map((o) => (
              <option key={o} value={o} className="dark:bg-slate-950">{o}</option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
            <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
          </div>
        </div>
      </div>

      {/* Estado Preservación */}
      <div className="min-w-[180px] flex-1 sm:flex-none">
        <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-500">Estado preservación</span>
        <div className="relative">
          <ShieldCheck size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-violet-500 dark:text-violet-400" />
          <select
            value={filters.estadoPreservacion}
            onChange={(e) => onChange('estadoPreservacion', e.target.value)}
            className="pl-9 pr-8 w-full min-h-[38px] text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500/50 appearance-none"
          >
            <option value="" className="dark:bg-slate-950">Todos los estados</option>
            {estadoOptions.map((o) => (
              <option key={o} value={o} className="dark:bg-slate-950">{o}</option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
            <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DashboardFilterBar({
  filters,
  onChange,
  onClearAll,
  proveedorOptions = [],
  ubicacionOptions = [],
  estadoOptions = [],
  activeCount = 0,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-4 shadow-none">
      {/* Desktop / tablet: controles en línea */}
      <div className="hidden md:flex items-end gap-4 w-full">
        <FilterControls
          filters={filters}
          onChange={onChange}
          proveedorOptions={proveedorOptions}
          ubicacionOptions={ubicacionOptions}
          estadoOptions={estadoOptions}
        />
        <Button 
          variant="secondary" 
          size="md" 
          onClick={onClearAll} 
          className="font-bold shrink-0 border-slate-250 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 text-slate-600 dark:text-slate-350 min-h-[38px]"
        >
          <Trash2 size={14} strokeWidth={2.2} />
          Limpiar filtros
        </Button>
      </div>

      {/* Móvil: botón que abre bottom sheet */}
      <div className="flex md:hidden items-center justify-between gap-3">
        <div className="relative flex-1">
          <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-500" />
          <select
            value={filters.period}
            onChange={(e) => onChange('period', e.target.value)}
            className="pl-9 pr-8 w-full min-h-[38px] text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900/50 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500/50 appearance-none"
          >
            {PERIODS.map((p) => (
              <option key={p.key} value={p.key} className="dark:bg-slate-950">{p.label}</option>
            ))}
          </select>
        </div>
        <Button
          variant="secondary"
          size="md"
          icon={SlidersHorizontal}
          onClick={() => setMobileOpen(true)}
          className="font-bold relative border-slate-200 dark:border-slate-800 rounded-lg"
          aria-label="Abrir filtros"
        >
          Filtros
          {activeCount > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-extrabold text-white">
              {activeCount}
            </span>
          )}
        </Button>
      </div>

      <Modal open={mobileOpen} onClose={() => setMobileOpen(false)} title="Filtros del dashboard" subtitle="Se aplican a todos los indicadores y gráficos">
        <div className="space-y-4">
          <FilterControls
            filters={filters}
            onChange={onChange}
            proveedorOptions={proveedorOptions}
            ubicacionOptions={ubicacionOptions}
            estadoOptions={estadoOptions}
          />
          <div className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-850">
            <Button variant="secondary" onClick={onClearAll} className="font-bold flex-1 rounded-lg flex items-center justify-center gap-1">
              <Trash2 size={14} strokeWidth={2.2} />
              Limpiar
            </Button>
            <Button variant="primary" onClick={() => setMobileOpen(false)} className="font-bold flex-1 rounded-lg">
              Ver resultados
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
