"use client";

import React, { useMemo, useState, useCallback, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { Reorder, useDragControls } from 'framer-motion';
import {
  PackagePlus,
  PackageMinus,
  ClipboardCheck,
  History,
  Boxes,
  ArrowRight,
  Warehouse,
  AlertTriangle,
  Clock,
  Calendar,
  ArrowDownToLine,
  ArrowUpFromLine,
  ImageOff,
  Check,
  TrendingUp,
  RefreshCw,
  GripVertical,
  Pencil,
} from 'lucide-react';
import Button from '@/components/ui/Button';
import { useLayoutConfigContext } from '@/lib/context/LayoutConfigContext';
import { reorderByKeys } from '@/lib/layoutOrder';
import EmptyState from '@/components/ui/EmptyState';
import Badge from '@/components/ui/Badge';
import Panel from '@/components/ui/Panel';
import Table, { THead, TBody } from '@/components/ui/Table';
import KpiCard from '@/components/dashboard/KpiCard';
import DashboardFilterBar from '@/components/dashboard/DashboardFilterBar';
import ActiveFilterChips from '@/components/dashboard/ActiveFilterChips';
import AlertPanel from '@/components/dashboard/AlertPanel';
import DashboardEmptyState from '@/components/dashboard/DashboardEmptyState';
import DashboardSkeleton, { ChartsSkeleton } from '@/components/dashboard/DashboardSkeleton';
import { useDashboardFilters } from '@/lib/hooks/useDashboardFilters';
import {
  computeStockMap,
  computeEstadoStock,
  formatDias,
  displayNoatumCode,
  formatDisplay,
  todayISO,
} from '@/lib/helpers';
import { STATUS_ORDER } from '@/lib/constants';
import {
  getPeriodRange,
  getPreviousRange,
  filterItems,
  filterStatuses,
  filterMovimientos,
  computeDelta,
  buildTrendSeries,
  buildNetTrendSeries,
  buildStockByLocation,
  buildStatusDistribution,
  buildProviderDistribution,
  buildTopMovers,
  buildAlerts,
} from '@/lib/dashboardMetrics';

const DashboardCharts = dynamic(() => import('@/components/dashboard/DashboardCharts'), {
  ssr: false,
  loading: () => <ChartsSkeleton />,
});

const QUICK_CLASSES = {
  recepciones: {
    icon: 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shadow-[0_2px_10px_rgba(16,185,129,0.12)]',
  },
  despachos: {
    icon: 'bg-rose-500/10 text-rose-500 border border-rose-500/20 shadow-[0_2px_10px_rgba(244,63,94,0.12)]',
  },
  ejecuciones: {
    icon: 'bg-violet-500/10 text-violet-500 border border-violet-500/20 shadow-[0_2px_10px_rgba(139,92,246,0.12)]',
  },
  movimientos: {
    icon: 'bg-amber-500/10 text-amber-500 border border-amber-500/20 shadow-[0_2px_10px_rgba(245,158,11,0.12)]',
  },
  items: {
    icon: 'bg-blue-500/10 text-blue-500 border border-blue-500/20 shadow-[0_2px_10px_rgba(59,130,246,0.12)]',
  },
  stock: {
    icon: 'bg-violet-500/10 text-violet-500 border border-violet-500/20 shadow-[0_2px_10px_rgba(139,92,246,0.12)]',
  },
};

const QUICK_ACCESS_TILES = [
  { key: 'items', label: 'Materiales', hint: 'Gestionar inventario', icon: Boxes },
  { key: 'recepciones', label: 'Recepciones', hint: 'Registrar entrada', icon: PackagePlus },
  { key: 'despachos', label: 'Despachos', hint: 'Registrar salida', icon: PackageMinus },
  { key: 'ejecuciones', label: 'Preservación', hint: 'Verificar estado', icon: ClipboardCheck },
  { key: 'stock', label: 'Inventario', hint: 'Control de stock', icon: Warehouse },
  { key: 'movimientos', label: 'Reportes', hint: 'Ver análisis', icon: History },
];

// Fila de una tarjeta mientras Soporte reordena los Accesos Rápidos:
// mismo criterio que NavItemRow en Sidebar.jsx — agarradera propia con
// dragListener={false}, así arrastrar nunca se confunde con navegar.
function QuickAccessRow({ tile }) {
  const controls = useDragControls();
  const Icon = tile.icon;
  const classes = QUICK_CLASSES[tile.key] || QUICK_CLASSES.movimientos;
  return (
    <Reorder.Item
      value={tile}
      dragListener={false}
      dragControls={controls}
      className="flex items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 select-none"
    >
      <span
        onPointerDown={(e) => controls.start(e)}
        className="flex h-8 w-8 shrink-0 cursor-grab items-center justify-center rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 active:cursor-grabbing touch-none"
      >
        <GripVertical size={16} />
      </span>
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${classes.icon}`}>
        <Icon size={18} strokeWidth={2} />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">{tile.label}</p>
        <p className="truncate text-[10px] font-semibold text-slate-400 dark:text-slate-500">{tile.hint}</p>
      </div>
    </Reorder.Item>
  );
}

function QuickActions({ onNavigate }) {
  const { quickAccessOrder, canEdit, setQuickAccessOrder } = useLayoutConfigContext();
  const [editing, setEditing] = useState(false);
  const tiles = reorderByKeys(QUICK_ACCESS_TILES, quickAccessOrder);

  return (
    <Panel
      title="Accesos rápidos"
      subtitle="Módulos y operaciones directas"
      className="shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/40"
      actions={canEdit && (
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className={`flex items-center gap-1.5 rounded-md border-2 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide cursor-pointer transition-colors ${
            editing
              ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {editing ? <Check size={12} /> : <Pencil size={12} />}
          {editing ? 'Listo' : 'Editar orden'}
        </button>
      )}
    >
      {editing ? (
        <Reorder.Group
          as="div"
          axis="y"
          values={tiles}
          onReorder={(newOrder) => setQuickAccessOrder(newOrder.map((t) => t.key))}
          className="space-y-2"
        >
          {tiles.map((tile) => <QuickAccessRow key={tile.key} tile={tile} />)}
        </Reorder.Group>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {tiles.map((tile) => {
            const Icon = tile.icon;
            const classes = QUICK_CLASSES[tile.key] || QUICK_CLASSES.movimientos;
            return (
              <button
                key={tile.key}
                onClick={() => onNavigate(tile.key)}
                className="flex flex-col items-center justify-center p-5 rounded-xl border border-slate-200 dark:border-slate-800/80 transition-all text-center cursor-pointer hover:shadow-md hover:-translate-y-1 active:scale-[0.96] active:duration-75 active:translate-y-0 bg-white dark:bg-[#131b35]/50 hover:bg-[#1a2342]/40"
              >
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl mb-3 transition-transform duration-200 ${classes.icon}`}>
                  <Icon size={20} strokeWidth={2} />
                </div>
                <p className="w-full truncate text-xs font-bold text-slate-800 dark:text-slate-200 leading-snug">{tile.label}</p>
                <p className="w-full truncate text-[10px] font-semibold text-slate-400 dark:text-slate-500 mt-1 leading-snug">{tile.hint}</p>
              </button>
            );
          })}
        </div>
      )}
    </Panel>
  );
}


function Dashboard({
  statuses = [],
  movimientos = [],
  items = [],
  catalogos = {},
  onQuickCheck,
  onNavigate,
  online = true,
  syncQueueLength = 0,
  loadError = null,
  onRetry,
}) {
  const { filters, setFilter, toggleFilter, setPeriod, clearAll, activeCount } = useDashboardFilters();
  const [retrying, setRetrying] = useState(false);
  const [currentTime, setCurrentTime] = useState('');
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      let hours = now.getHours();
      const minutes = now.getMinutes().toString().padStart(2, '0');
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      hours = hours ? hours : 12;
      setCurrentTime(`${hours}:${minutes} ${ampm}`);
    };
    updateTime();
    const timer = setInterval(updateTime, 30000);
    return () => clearInterval(timer);
  }, []);

  const handleRetry = useCallback(async () => {
    if (!onRetry) return;
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  }, [onRetry]);

  // Sin memoizar a propósito — ver mismo comentario en app/page.js:
  // con dependencias vacías el dashboard quedaba mostrando "hoy" como el
  // día en que se cargó la página, para siempre, aunque la tablet
  // siguiera abierta al día siguiente.
  const today = todayISO();
  const { from, to } = useMemo(
    () => getPeriodRange(filters.period, today, filters.dateFrom, filters.dateTo),
    [filters.period, filters.dateFrom, filters.dateTo, today]
  );
  const { from: prevFrom, to: prevTo } = useMemo(() => getPreviousRange({ from, to }), [from, to]);

  const filteredItems = useMemo(
    () => filterItems(items, { proveedor: filters.proveedor, ubicacion: filters.ubicacion }),
    [items, filters.proveedor, filters.ubicacion]
  );
  const filteredItemIdSet = useMemo(() => new Set(filteredItems.map((it) => it.id)), [filteredItems]);

  const filteredStatuses = useMemo(
    () => filterStatuses(statuses, filteredItemIdSet, filters.estadoPreservacion),
    [statuses, filteredItemIdSet, filters.estadoPreservacion]
  );

  const movimientosPeriodo = useMemo(
    () => filterMovimientos(movimientos, filteredItemIdSet, { from, to, tipoMovimiento: filters.tipoMovimiento }),
    [movimientos, filteredItemIdSet, from, to, filters.tipoMovimiento]
  );
  const movimientosPeriodoPrevio = useMemo(
    () => filterMovimientos(movimientos, filteredItemIdSet, { from: prevFrom, to: prevTo, tipoMovimiento: filters.tipoMovimiento }),
    [movimientos, filteredItemIdSet, prevFrom, prevTo, filters.tipoMovimiento]
  );

  const itemsConStock = useMemo(() => {
    const stockMap = computeStockMap(movimientos);
    return filteredItems.map((item) => {
      const stockInfo = stockMap.get(item.id) || { entradas: 0, salidas: 0, actual: 0 };
      return { item, stockInfo, estadoStock: computeEstadoStock(stockInfo.actual, stockInfo.entradas) };
    });
  }, [filteredItems, movimientos]);
  const stockDisponible = useMemo(
    () => itemsConStock.reduce((sum, s) => sum + s.stockInfo.actual, 0),
    [itemsConStock]
  );

  const recepciones = useMemo(() => movimientosPeriodo.filter((m) => m.tipo === 'Entrada'), [movimientosPeriodo]);
  const despachos = useMemo(() => movimientosPeriodo.filter((m) => m.tipo === 'Salida'), [movimientosPeriodo]);
  const recepcionesPrev = useMemo(() => movimientosPeriodoPrevio.filter((m) => m.tipo === 'Entrada'), [movimientosPeriodoPrevio]);
  const despachosPrev = useMemo(() => movimientosPeriodoPrevio.filter((m) => m.tipo === 'Salida'), [movimientosPeriodoPrevio]);

  const materialesSinEvidencia = useMemo(
    () => filteredItems.filter((it) => !it.fotoCount || it.fotoCount === 0),
    [filteredItems]
  );

  const kpis = useMemo(() => {
    const enPlazo = filteredStatuses.filter((s) => s.estado === 'En Plazo').length;
    const proximas = filteredStatuses.filter((s) => s.estado === 'Próximo').length;
    const vencidas = filteredStatuses.filter((s) => s.estado === 'Atrasado').length;
    return {
      totalMateriales: filteredItems.length,
      stockDisponible,
      recepciones: recepciones.length,
      despachos: despachos.length,
      enPlazo,
      proximas,
      vencidas,
      sinEvidencia: materialesSinEvidencia.length,
      deltaRecepciones: computeDelta(recepciones.length, recepcionesPrev.length),
      deltaDespachos: computeDelta(despachos.length, despachosPrev.length),
    };
  }, [filteredStatuses, filteredItems, stockDisponible, recepciones, despachos, recepcionesPrev, despachosPrev, materialesSinEvidencia]);

  const trend = useMemo(() => buildTrendSeries(movimientosPeriodo, from, to), [movimientosPeriodo, from, to]);
  const netTrend = useMemo(() => buildNetTrendSeries(trend), [trend]);
  const statusDistribution = useMemo(() => buildStatusDistribution(filteredStatuses), [filteredStatuses]);
  const providerDistribution = useMemo(() => buildProviderDistribution(filteredItems), [filteredItems]);
  const topMovers = useMemo(() => buildTopMovers(filteredItems, movimientosPeriodo), [filteredItems, movimientosPeriodo]);
  const stockByLocation = useMemo(() => buildStockByLocation(filteredItems, movimientos), [filteredItems, movimientos]);
  const maxStockUbicacion = useMemo(() => Math.max(...stockByLocation.map((u) => u.stock), 1), [stockByLocation]);
  const maxMovimientosTop = useMemo(() => Math.max(...topMovers.map((m) => m.movimientos), 1), [topMovers]);

  const urgentes = useMemo(
    () =>
      filteredStatuses
        .filter((s) => s.estado === 'Atrasado' || s.estado === 'Próximo')
        .sort((a, b) => (a.dias ?? 0) - (b.dias ?? 0))
        .slice(0, 6),
    [filteredStatuses]
  );

  const movimientosSinEvidencia = useMemo(
    () =>
      [...movimientosPeriodo]
        .filter((m) => !m.fotoCount || m.fotoCount === 0)
        .sort((a, b) => (b.fechaHora || '').localeCompare(a.fechaHora || '')),
    [movimientosPeriodo]
  );

  const alerts = useMemo(
    () =>
      buildAlerts({
        statuses: filteredStatuses,
        itemsConStock,
        movimientosSinEvidencia,
        online,
        syncQueueLength,
      }),
    [filteredStatuses, itemsConStock, movimientosSinEvidencia, online, syncQueueLength]
  );

  const itemsById = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const estadoStockById = useMemo(() => new Map(itemsConStock.map((s) => [s.item.id, s.estadoStock])), [itemsConStock]);

  const tableRows = useMemo(
    () => [...movimientosPeriodo].sort((a, b) => (b.fechaHora || '').localeCompare(a.fechaHora || '')).slice(0, 8),
    [movimientosPeriodo]
  );

  const chips = useMemo(() => {
    const list = [];
    if (filters.proveedor) list.push({ key: 'proveedor', label: `Proveedor: ${filters.proveedor}`, onRemove: () => setFilter('proveedor', '') });
    if (filters.ubicacion) list.push({ key: 'ubicacion', label: `Ubicación: ${filters.ubicacion}`, onRemove: () => setFilter('ubicacion', '') });
    if (filters.tipoMovimiento) list.push({ key: 'tipoMovimiento', label: `Tipo: ${filters.tipoMovimiento}`, onRemove: () => setFilter('tipoMovimiento', '') });
    if (filters.estadoPreservacion) list.push({ key: 'estadoPreservacion', label: `Estado: ${filters.estadoPreservacion}`, onRemove: () => setFilter('estadoPreservacion', '') });
    if (filters.period === 'custom' && (filters.dateFrom || filters.dateTo)) {
      list.push({ key: 'periodo', label: `Rango: ${filters.dateFrom || '…'} → ${filters.dateTo || '…'}`, onRemove: () => setPeriod('month') });
    }
    return list;
  }, [filters, setFilter, setPeriod]);

  const handleSelectEstado = useCallback((estado) => toggleFilter('estadoPreservacion', estado), [toggleFilter]);
  const handleSelectProveedor = useCallback(
    (proveedor) => {
      if (proveedor === 'Sin proveedor') return;
      toggleFilter('proveedor', proveedor);
    },
    [toggleFilter]
  );
  const handleSelectUbicacion = useCallback(
    (ubicacion) => {
      if (ubicacion === 'Sin ubicación') return;
      toggleFilter('ubicacion', ubicacion);
    },
    [toggleFilter]
  );

  const handleSelectAlert = useCallback(
    (alert) => {
      if (alert.id === 'vencidas' || alert.id === 'proximas') onNavigate('ejecuciones');
      else if (alert.id === 'stock') onNavigate('stock');
      else if (alert.id === 'evidencia') onNavigate('movimientos');
      else if (alert.id === 'sync' || alert.id === 'offline') handleRetry();
    },
    [onNavigate, handleRetry]
  );

  const formattedDate = useMemo(() => {
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    return new Date().toLocaleDateString('es-ES', options);
  }, []);

  // El estado de error bloquea la pantalla solo cuando de verdad no hay
  // nada que mostrar. Si falló la última carga por red (típico estando
  // offline) pero ya hay materiales/movimientos en memoria — sea de una
  // carga previa exitosa o del snapshot local hidratado al abrir la app
  // sin conexión (ver useAppData.js) — se sigue viendo el dashboard con
  // esos datos; el banner de "Modo offline" ya avisa que la conexión
  // está caída, no hace falta duplicar el aviso tapando los KPIs.
  if (loadError && items.length === 0) {
    return (
      <div className="space-y-6">
        <QuickActions onNavigate={onNavigate} />
        <Panel title="Dashboard ejecutivo">
          <DashboardEmptyState variant="error" onAction={handleRetry} />
        </Panel>
      </div>
    );
  }

  const noData = filteredItems.length === 0;
  const isRefreshing = retrying;

  return (
    <div className="dashboard-container-root space-y-6">
      {/* Cabecera del Dashboard */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between py-4 border-b border-slate-100 dark:border-slate-800/60 pb-6 w-full">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white font-sans flex items-center gap-1.5">
            Centro de Operaciones
            <span className="text-blue-500 animate-pulse">✦</span>
          </h1>
          <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 mt-1">
            Resumen general del estado del inventario y operaciones logísticas
          </p>
        </div>
        
        <div className="flex items-center gap-3 self-start md:self-auto w-full md:w-auto">
          {/* Caja de Fecha/Hora */}
          <div className="flex items-center gap-3 bg-white dark:bg-[#131b35]/50 border border-slate-200 dark:border-slate-800/80 rounded-xl px-4 py-2 shadow-sm min-h-[44px]">
            <Calendar size={18} className="text-blue-500 shrink-0" strokeWidth={2.2} />
            <div className="flex flex-col">
              <span className="text-[11px] font-bold text-slate-705 dark:text-slate-200 leading-tight">
                {formattedDate}
              </span>
              <span className="text-[10px] font-mono font-bold text-slate-400 dark:text-slate-500 mt-0.5 leading-tight">
                {currentTime || '12:00 PM'}
              </span>
            </div>
          </div>

          {onRetry && (
            <Button
              variant="primary"
              size="md"
              onClick={handleRetry}
              disabled={isRefreshing}
              className="flex items-center gap-2 font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-md hover:shadow-blue-500/20 border border-blue-500 transition-all min-h-[44px] px-4 shrink-0"
            >
              <RefreshCw size={14} className={`${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Actualizando...' : 'Actualizar'}
            </Button>
          )}
        </div>
      </div>

      <QuickActions onNavigate={onNavigate} />

      <DashboardFilterBar
        filters={filters}
        onChange={setFilter}
        onClearAll={clearAll}
        proveedorOptions={catalogos.proveedores || []}
        ubicacionOptions={catalogos.ubicaciones || []}
        estadoOptions={STATUS_ORDER}
        activeCount={activeCount}
      />

      <ActiveFilterChips chips={chips} onClearAll={clearAll} />

      {retrying ? (
        <DashboardSkeleton />
      ) : noData ? (
        <Panel 
          title="Dashboard ejecutivo"
          className="shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80"
        >
          <DashboardEmptyState variant="empty" onAction={clearAll} />
        </Panel>
      ) : (
        <>
          {/* Tarjetas KPI */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-8">
            <KpiCard label="Total materiales" value={kpis.totalMateriales} icon={Boxes} tone="blue" onClick={() => onNavigate('items')} />
            <KpiCard label="Stock disponible" value={kpis.stockDisponible} secondaryLabel="Saldo actual" icon={Warehouse} tone="emerald" onClick={() => onNavigate('stock')} />
            <KpiCard label="Recepciones" value={kpis.recepciones} delta={kpis.deltaRecepciones} icon={ArrowDownToLine} tone="blue" onClick={() => onNavigate('recepciones')} />
            <KpiCard label="Despachos" value={kpis.despachos} delta={kpis.deltaDespachos} icon={ArrowUpFromLine} tone="rose" onClick={() => onNavigate('despachos')} />
            <KpiCard label="Preservación en plazo" value={kpis.enPlazo} icon={ClipboardCheck} tone="purple" onClick={() => onNavigate('ejecuciones')} />
            <KpiCard label="Próximas a vencer" value={kpis.proximas} icon={Calendar} tone="purple" onClick={() => onNavigate('ejecuciones')} />
            <KpiCard label="Preservación vencida" value={kpis.vencidas} icon={Clock} tone="amber" onClick={() => onNavigate('ejecuciones')} />
            <KpiCard label="Sin evidencia" value={kpis.sinEvidencia} icon={ImageOff} tone="rose" onClick={() => onNavigate('items')} />
          </div>

          {/* Visualizaciones (máx. 6, con carga diferida de Recharts) */}
          <DashboardCharts
            trend={trend}
            netTrend={netTrend}
            statusDistribution={statusDistribution}
            providerDistribution={providerDistribution}
            onSelectEstado={handleSelectEstado}
            onSelectProveedor={handleSelectProveedor}
            activeEstado={filters.estadoPreservacion}
            activeProveedor={filters.proveedor}
          />

          {/* Alertas + paneles secundarios */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <AlertPanel alerts={alerts} onSelect={handleSelectAlert} />

            <Panel
              title="Requieren atención pronto"
              subtitle="Vencimiento de preservación activo"
              className="shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80"
              actions={
                <Button size="sm" variant="ghost" onClick={() => onNavigate('ejecuciones')} className="text-blue-600 dark:text-blue-500 font-bold flex items-center hover:bg-slate-50 dark:hover:bg-slate-900 rounded-md px-1.5 py-0.5">
                  Ver todos <ArrowRight size={14} className="ml-1 text-blue-600 dark:text-blue-400" strokeWidth={2.5} />
                </Button>
              }
            >
              {urgentes.length === 0 ? (
                <EmptyState icon={Check} title="Nada urgente" subtitle="No hay ítems vencidos ni por vencer con estos filtros." />
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/60 max-h-[280px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700">
                  {urgentes.map((s) => (
                    <li key={s.item.id} className="flex items-center gap-3 py-2.5 transition-colors hover:bg-slate-50/40 dark:hover:bg-slate-900/10 rounded-lg px-1.5 -mx-1.5">
                      <div className="shrink-0">
                        <Badge status={s.estado} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">{s.item.descripcion}</p>
                        <p className="truncate text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                          <span className="font-mono text-slate-500 dark:text-slate-400 font-bold">{displayNoatumCode(s.item)}</span> · {s.item.ubicacion} · {formatDias(s.dias)}
                        </p>
                      </div>
                      <button 
                        onClick={() => onQuickCheck(s.item.id)} 
                        className="flex h-7 px-3 items-center justify-center text-[10px] font-bold border border-blue-200 dark:border-blue-900/50 hover:border-blue-300 dark:hover:border-blue-800 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/20 dark:hover:bg-blue-900/30 text-blue-700 dark:text-blue-400 transition-all hover:shadow-sm cursor-pointer shadow-sm active:scale-[0.94] active:duration-75"
                        aria-label={`Registrar chequeo de ${s.item.descripcion}`}
                      >
                        Check
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel 
              title="Stock por Ubicación" 
              subtitle="Clic en una fila para filtrar"
              className="shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80"
            >
              {stockByLocation.length === 0 ? (
                <EmptyState icon={Warehouse} title="Sin datos de ubicación" />
              ) : (
                <div className="space-y-3.5 max-h-[280px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700">
                  {stockByLocation.map((u) => {
                    const pct = (u.stock / maxStockUbicacion) * 100;
                    const active = filters.ubicacion === u.ubicacion;
                    return (
                      <button
                        key={u.ubicacion}
                        type="button"
                        onClick={() => handleSelectUbicacion(u.ubicacion)}
                        className={`w-full space-y-1 text-left cursor-pointer rounded-lg -mx-1.5 px-2.5 py-1.5 transition-all active:scale-[0.98] active:duration-75 ${active ? 'bg-blue-50/70 dark:bg-blue-950/20 border border-blue-100/50 dark:border-blue-900/30' : 'hover:bg-slate-50/50 dark:hover:bg-slate-900/30 border border-transparent'}`}
                      >
                        <div className="flex justify-between text-[11px] font-bold">
                          <span className="text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <Warehouse size={13} className="text-slate-400 dark:text-slate-500 shrink-0" strokeWidth={2.2} />
                            <span className="truncate max-w-[130px]">{u.ubicacion}</span>
                          </span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {u.stock} <span className="text-[9px] text-slate-400 dark:text-slate-500 font-sans font-semibold">({u.items} items)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800/80 overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 dark:from-blue-600 dark:to-indigo-600 transition-all duration-300" style={{ width: `${pct}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Panel>
          </div>

          {/* Top materiales con mayor movimiento */}
          <Panel 
            title="Top materiales con mayor movimiento" 
            subtitle="En el período y filtros seleccionados"
            className="shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80"
          >
            {topMovers.length === 0 ? (
              <EmptyState icon={TrendingUp} title="Sin movimientos en el período" />
            ) : (
              <div className="space-y-4">
                {topMovers.map((m, i) => {
                  const pct = (m.movimientos / maxMovimientosTop) * 100;
                  return (
                    <div key={m.itemId} className="flex items-center gap-3">
                      <span className="w-5 shrink-0 text-xs font-extrabold text-slate-400 dark:text-slate-500 font-mono">{i + 1}</span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-bold text-slate-700 dark:text-slate-350">{m.item.descripcion}</span>
                          <span className="shrink-0 font-mono font-bold text-slate-900 dark:text-white">{m.movimientos} mov.</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800/85 overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 dark:from-blue-600 dark:to-indigo-600 transition-all duration-300" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* Tabla resumida de últimos movimientos */}
          <Panel
            title="Últimos movimientos"
            subtitle="Con los filtros activos"
            className="shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80"
            actions={
              <Button size="sm" variant="ghost" onClick={() => onNavigate('movimientos')} className="text-blue-600 dark:text-blue-500 font-bold flex items-center hover:bg-slate-50 dark:hover:bg-slate-900 rounded-md px-1.5 py-0.5">
                Ver historial completo <ArrowRight size={14} className="ml-1 text-blue-600 dark:text-blue-400" strokeWidth={2.5} />
              </Button>
            }
          >
            {tableRows.length === 0 ? (
              <EmptyState icon={History} title="Sin movimientos para estos filtros" />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200/60 dark:border-slate-800/50 bg-white dark:bg-slate-900/20">
                <Table maxH="380px" className="w-full">
                  <THead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/60">
                      <th className="text-[9px] uppercase font-bold tracking-widest text-slate-450 dark:text-slate-500 py-4 px-5 text-left">Código Noatum</th>
                      <th className="text-[9px] uppercase font-bold tracking-widest text-slate-450 dark:text-slate-500 py-4 px-5 text-center">Tipo</th>
                      <th className="text-[9px] uppercase font-bold tracking-widest text-slate-450 dark:text-slate-500 py-4 px-5 text-left">Cantidad</th>
                      <th className="text-[9px] uppercase font-bold tracking-widest text-slate-450 dark:text-slate-500 py-4 px-5 text-left">Ubicación</th>
                      <th className="text-[9px] uppercase font-bold tracking-widest text-slate-450 dark:text-slate-500 py-4 px-5 text-left">Usuario</th>
                      <th className="text-[9px] uppercase font-bold tracking-widest text-slate-450 dark:text-slate-500 py-4 px-5 text-left">Fecha</th>
                      <th className="text-[9px] uppercase font-bold tracking-widest text-slate-450 dark:text-slate-500 py-4 px-5 text-center">Estado</th>
                    </tr>
                  </THead>
                  <TBody>
                    {tableRows.map((m) => {
                      const item = itemsById.get(m.itemId);
                      const estadoStock = estadoStockById.get(m.itemId);
                      return (
                        <tr
                          key={m.id}
                          onClick={() => onNavigate('movimientos')}
                          className="cursor-pointer transition-colors odd:bg-slate-50/20 dark:odd:bg-slate-900/10 hover:bg-slate-100/40 dark:hover:bg-slate-850/40 active:bg-slate-150/60 dark:active:bg-slate-800/60 border-b border-slate-100/60 dark:border-slate-900 last:border-b-0"
                          tabIndex={0}
                          role="button"
                          aria-label={`Ver detalle del movimiento ${m.id}`}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onNavigate('movimientos');
                            }
                          }}
                        >
                          <td className="font-mono py-4 px-5 font-bold text-xs text-slate-700 dark:text-slate-350">{displayNoatumCode(item) || '—'}</td>
                          <td className="py-4 px-5 text-center">
                            <span className={`inline-flex items-center justify-center gap-1.5 text-[10px] font-extrabold px-3 py-1 rounded-full ${m.tipo === 'Entrada' ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-500 border border-rose-500/20'}`}>
                              {m.tipo === 'Entrada' ? <ArrowDownToLine size={12} strokeWidth={2.5} /> : <ArrowUpFromLine size={12} strokeWidth={2.5} />}
                              {m.tipo === 'Entrada' ? 'Recepción' : 'Despacho'}
                            </span>
                          </td>
                          <td className="font-mono py-4 px-5 font-extrabold text-xs text-slate-800 dark:text-slate-200">{m.cantidad}</td>
                          <td className="py-4 px-5 text-xs text-slate-600 dark:text-slate-400 font-semibold">{item?.ubicacion || '—'}</td>
                          <td className="py-4 px-5 text-xs text-slate-600 dark:text-slate-400 font-semibold">{m.usuario || '—'}</td>
                          <td className="py-4 px-5 text-xs text-slate-500 dark:text-slate-500 font-mono font-semibold">{formatDisplay(m.fecha)}</td>
                          <td className="status-cell py-4 px-5 text-center">{estadoStock ? <Badge status={estadoStock} type="stock" /> : '—'}</td>
                        </tr>
                      );
                    })}
                  </TBody>
                </Table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

export default React.memo(Dashboard);

