import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ClipboardList, ShieldQuestion, PlayCircle, CheckCircle2, Clock, AlertTriangle, ImageOff, ListChecks,
  ListTodo, History, Bell, User, PlayCircle as PlayIcon, Eye,
} from 'lucide-react';
import KpiCard from '@/components/dashboard/KpiCard';
import Panel from '@/components/ui/Panel';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import Select from '@/components/ui/Select';
import TextInput from '@/components/ui/TextInput';
import Field from '@/components/ui/Field';
import { ChartsSkeleton } from '@/components/dashboard/DashboardSkeleton';
import { buildStatusDistribution, buildProviderDistribution } from '@/lib/dashboardMetrics';
import { fuzzyIncludes, displayNoatumCode, formatDisplay, todayISO } from '@/lib/helpers';

// Igual criterio que el Dashboard general: Recharts + d3 solo se
// descargan cuando hace falta pintar los gráficos, no en el bundle
// inicial del Centro de Preservación.
const PreservacionCharts = dynamic(() => import('@/components/dashboard/PreservacionCharts'), {
  ssr: false,
  loading: () => <ChartsSkeleton />,
});

const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;

// Agrupa ejecuciones por semana calendario (lunes a domingo, igual criterio
// que el resto de la app para "esta semana") de las últimas 8 semanas.
function buildTrendSemanal(ejecuciones, today) {
  const hoy = new Date(`${today}T00:00:00`);
  const lunesActual = new Date(hoy);
  const diaSemana = (lunesActual.getDay() + 6) % 7; // 0=lunes
  lunesActual.setDate(lunesActual.getDate() - diaSemana);

  const semanas = [];
  for (let i = 7; i >= 0; i--) {
    const inicio = new Date(lunesActual.getTime() - i * SEMANA_MS);
    const fin = new Date(inicio.getTime() + SEMANA_MS - 1);
    semanas.push({ inicio, fin, cantidad: 0 });
  }

  for (const e of ejecuciones) {
    if (!e.fecha) continue;
    const fecha = new Date(`${e.fecha}T00:00:00`);
    const semana = semanas.find((s) => fecha >= s.inicio && fecha <= s.fin);
    if (semana) semana.cantidad++;
  }

  return semanas.map((s) => ({
    label: s.inicio.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' }),
    cantidad: s.cantidad,
  }));
}

const ESTADO_OPTIONS = ['Atrasado', 'Próximo', 'En Plazo', 'Sin registro', 'Entregado', 'No aplica'];

// Resumen visual del Centro de Preservación (estilo Power BI, igual
// convención de color que el Dashboard general del Sprint 2A: azul para
// conteos neutrales, verde/ámbar/rojo solo para estados operacionales).
// No carga fotografías — todos los conteos usan `fotoCount`, ya incluido
// en los datos que la app trae de por sí.
export default function CentroPreservacionResumen({ statuses = [], ejecuciones = [], catalogos = {}, onNavigateTab, onIniciarProtocolo, onVerHistorial }) {
  const [filters, setFilters] = useState({
    query: '', proveedor: '', ubicacion: '', estado: '', dateFrom: '', dateTo: '',
  });
  const today = useMemo(() => todayISO(), []);

  const setFilter = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));

  const filteredStatuses = useMemo(() => {
    return statuses.filter((s) => {
      const it = s.item;
      if (filters.query && !(
        fuzzyIncludes(displayNoatumCode(it), filters.query) ||
        fuzzyIncludes(it?.itemCode, filters.query) ||
        fuzzyIncludes(it?.tag, filters.query) ||
        fuzzyIncludes(it?.descripcion, filters.query) ||
        fuzzyIncludes(it?.proveedor, filters.query) ||
        fuzzyIncludes(it?.ubicacion, filters.query)
      )) return false;
      if (filters.proveedor && it?.proveedor !== filters.proveedor) return false;
      if (filters.ubicacion && it?.ubicacion !== filters.ubicacion) return false;
      if (filters.estado && s.estado !== filters.estado) return false;
      return true;
    });
  }, [statuses, filters]);

  const filteredEjecuciones = useMemo(() => {
    return ejecuciones.filter((e) => {
      if (filters.dateFrom && (!e.fecha || e.fecha < filters.dateFrom)) return false;
      if (filters.dateTo && (!e.fecha || e.fecha > filters.dateTo)) return false;
      return true;
    });
  }, [ejecuciones, filters.dateFrom, filters.dateTo]);

  const kpis = useMemo(() => {
    let pendientesClasif = 0, requieren = 0, enProceso = 0, proximos = 0, vencidos = 0, sinEvidencia = 0;
    for (const s of filteredStatuses) {
      const clasif = s.item?.clasificacionPreservacion || 'PENDIENTE';
      if (clasif === 'PENDIENTE') pendientesClasif++;
      if (clasif === 'REQUIERE') {
        requieren++;
        // Mismo criterio que la pestaña "En proceso" del Centro (ver
        // CentroPreservacionView): incluye "Sin registro" porque un
        // material que requiere preservación pero aún no tiene ningún
        // chequeo también está "en proceso" de iniciar su plan.
        if (['En Plazo', 'Próximo', 'Sin registro'].includes(s.estado)) enProceso++;
        if (!s.item?.fotoCount) sinEvidencia++;
      }
      if (s.estado === 'Próximo') proximos++;
      // Mismo criterio que la pestaña "Vencidos".
      if (clasif === 'REQUIERE' && s.estado === 'Atrasado') vencidos++;
    }
    const finalizadosHoy = filteredEjecuciones.filter((e) => e.fecha === today).length;
    return { pendientesClasif, requieren, enProceso, finalizadosHoy, proximos, vencidos, sinEvidencia, totalProtocolos: filteredEjecuciones.length };
  }, [filteredStatuses, filteredEjecuciones, today]);

  const trendSemanal = useMemo(() => buildTrendSemanal(filteredEjecuciones, today), [filteredEjecuciones, today]);

  const statusDistribution = useMemo(
    () => buildStatusDistribution(filteredStatuses.filter((s) => s.item?.clasificacionPreservacion === 'REQUIERE')),
    [filteredStatuses]
  );

  const vencidosPorProveedor = useMemo(() => {
    const vencidos = filteredStatuses.filter((s) => s.item?.clasificacionPreservacion === 'REQUIERE' && s.estado === 'Atrasado');
    return buildProviderDistribution(vencidos.map((s) => s.item));
  }, [filteredStatuses]);

  // "Mi trabajo hoy": cola de materiales que ya requieren preservación y
  // tienen un protocolo pendiente de iniciar o continuar — priorizando lo
  // atrasado y lo próximo a vencer. No existe un concepto de "asignación
  // por usuario" en el modelo de datos (una sola cola compartida por
  // diseño), así que esto es esa cola compartida, no una bandeja privada.
  const miTrabajoHoy = useMemo(() => {
    const prioridad = { 'Atrasado': 0, 'Próximo': 1, 'Sin registro': 2, 'En Plazo': 3 };
    return filteredStatuses
      .filter((s) => s.item?.clasificacionPreservacion === 'REQUIERE' && ['En Plazo', 'Próximo', 'Sin registro', 'Atrasado'].includes(s.estado))
      .sort((a, b) => (prioridad[a.estado] ?? 9) - (prioridad[b.estado] ?? 9))
      .slice(0, 6);
  }, [filteredStatuses]);

  // Actividad reciente: últimos protocolos ejecutados con quién y cuándo.
  const actividadReciente = useMemo(() => {
    const itemsById = new Map(statuses.map((s) => [s.item.id, s.item]));
    return [...filteredEjecuciones]
      .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))
      .slice(0, 6)
      .map((e) => ({ ...e, item: itemsById.get(e.itemId) }));
  }, [filteredEjecuciones, statuses]);

  // Alertas: vencidos, sin evidencia, próximos a vencer — mismos criterios
  // que las tarjetas KPI, listados aquí para acción rápida.
  const alertas = useMemo(() => {
    const list = [];
    for (const s of filteredStatuses) {
      const clasif = s.item?.clasificacionPreservacion || 'PENDIENTE';
      if (clasif !== 'REQUIERE') continue;
      if (s.estado === 'Atrasado') list.push({ tipo: 'vencido', status: s });
      else if (!s.item?.fotoCount) list.push({ tipo: 'sin-evidencia', status: s });
      else if (s.estado === 'Próximo') list.push({ tipo: 'proximo', status: s });
    }
    const orden = { vencido: 0, 'sin-evidencia': 1, proximo: 2 };
    return list.sort((a, b) => orden[a.tipo] - orden[b.tipo]).slice(0, 8);
  }, [filteredStatuses]);

  const ALERT_CONFIG = {
    vencido: { label: 'Preservación vencida', tone: 'text-rose-700 dark:text-rose-400', icon: AlertTriangle },
    'sin-evidencia': { label: 'Sin evidencia fotográfica', tone: 'text-amber-700 dark:text-amber-400', icon: ImageOff },
    proximo: { label: 'Próximo a vencer', tone: 'text-amber-700 dark:text-amber-400', icon: Clock },
  };

  return (
    <div className="space-y-5">
      <Panel title="Filtros" subtitle="Se aplican a todos los indicadores de este resumen">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Buscar">
            <TextInput
              value={filters.query}
              onChange={(e) => setFilter('query', e.target.value)}
              placeholder="Código, Item Code, TAG, descripción…"
            />
          </Field>
          <Field label="Proveedor">
            <Select options={catalogos.proveedores || []} value={filters.proveedor} onChange={(e) => setFilter('proveedor', e.target.value)} placeholder="Todos" />
          </Field>
          <Field label="Ubicación">
            <Select options={catalogos.ubicaciones || []} value={filters.ubicacion} onChange={(e) => setFilter('ubicacion', e.target.value)} placeholder="Todas" />
          </Field>
          <Field label="Estado">
            <Select options={ESTADO_OPTIONS} value={filters.estado} onChange={(e) => setFilter('estado', e.target.value)} placeholder="Todos" />
          </Field>
          <Field label="Desde">
            <TextInput type="date" value={filters.dateFrom} onChange={(e) => setFilter('dateFrom', e.target.value)} className="normal-case" />
          </Field>
          <Field label="Hasta">
            <TextInput type="date" value={filters.dateTo} onChange={(e) => setFilter('dateTo', e.target.value)} className="normal-case" />
          </Field>
        </div>
      </Panel>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-8">
        <KpiCard label="Pend. clasificación" value={kpis.pendientesClasif} icon={ShieldQuestion} tone="amber" onClick={() => onNavigateTab('pendientes-clasificacion')} />
        <KpiCard label="Requieren preservación" value={kpis.requieren} icon={ClipboardList} tone="blue" />
        <KpiCard label="En proceso" value={kpis.enProceso} icon={PlayCircle} tone="blue" onClick={() => onNavigateTab('en-proceso')} />
        <KpiCard label="Finalizados hoy" value={kpis.finalizadosHoy} icon={CheckCircle2} tone="emerald" onClick={() => onNavigateTab('finalizados')} />
        <KpiCard label="Próximos a vencer" value={kpis.proximos} icon={Clock} tone="amber" />
        <KpiCard label="Vencidos" value={kpis.vencidos} icon={AlertTriangle} tone="rose" onClick={() => onNavigateTab('vencidos')} />
        <KpiCard label="Sin evidencia" value={kpis.sinEvidencia} icon={ImageOff} tone="amber" />
        <KpiCard label="Protocolos ejecutados" value={kpis.totalProtocolos} icon={ListChecks} tone="blue" onClick={() => onNavigateTab('protocolos')} />
      </div>

      <PreservacionCharts
        trendSemanal={trendSemanal}
        statusDistribution={statusDistribution}
        vencidosPorProveedor={vencidosPorProveedor}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel title="Mi trabajo hoy" subtitle="Materiales con preservación pendiente de continuar" className="xl:col-span-1">
          {miTrabajoHoy.length === 0 ? (
            <EmptyState icon={ListTodo} title="Sin pendientes" subtitle="No hay materiales esperando un chequeo en este momento." />
          ) : (
            <div className="space-y-2.5">
              {miTrabajoHoy.map((s) => (
                <div key={s.item.id} className="flex items-center gap-3 rounded-xl border border-slate-150 dark:border-slate-850 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">{displayNoatumCode(s.item)}</span>
                      <Badge status={s.estado} />
                    </div>
                    <p className="mt-0.5 truncate text-xs font-semibold text-slate-600 dark:text-slate-400">{s.item.descripcion}</p>
                  </div>
                  <Button size="sm" variant="primary" icon={PlayIcon} onClick={() => onIniciarProtocolo?.(s.item.id)} className="shrink-0">
                    {s.estado === 'Sin registro' ? 'Iniciar' : 'Continuar'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Actividad reciente" subtitle="Últimos protocolos ejecutados" className="xl:col-span-1">
          {actividadReciente.length === 0 ? (
            <EmptyState icon={History} title="Sin actividad" subtitle="Todavía no se registraron chequeos de preservación." />
          ) : (
            <div className="space-y-2.5">
              {actividadReciente.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => e.itemId && onVerHistorial?.(e.itemId)}
                  className="w-full flex items-center gap-3 rounded-xl border border-slate-150 dark:border-slate-850 p-3 text-left hover:border-slate-350 dark:hover:border-slate-700 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">{e.item ? displayNoatumCode(e.item) : 'Material'}</span>
                    <p className="mt-0.5 truncate text-xs font-semibold text-slate-600 dark:text-slate-400">{e.item?.descripcion || '—'}</p>
                    <div className="mt-1 flex items-center gap-2 text-[11px] font-semibold text-slate-450">
                      <span className="flex items-center gap-1"><User size={11} />{e.usuario || 'Desconocido'}</span>
                      <span>·</span>
                      <span className="font-mono">{formatDisplay(e.fecha)}</span>
                    </div>
                  </div>
                  <Eye size={15} className="shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Alertas" subtitle="Vencidos, sin evidencia y próximos a vencer" className="xl:col-span-1">
          {alertas.length === 0 ? (
            <EmptyState icon={Bell} title="Sin alertas" subtitle="No hay materiales que requieran atención inmediata." />
          ) : (
            <div className="space-y-2.5">
              {alertas.map(({ tipo, status: s }) => {
                const cfg = ALERT_CONFIG[tipo];
                const Icon = cfg.icon;
                return (
                  <button
                    key={`${tipo}-${s.item.id}`}
                    type="button"
                    onClick={() => onVerHistorial?.(s.item.id)}
                    className="w-full flex items-center gap-3 rounded-xl border border-slate-150 dark:border-slate-850 p-3 text-left hover:border-slate-350 dark:hover:border-slate-700 transition-colors"
                  >
                    <Icon size={16} className={`shrink-0 ${cfg.tone}`} />
                    <div className="min-w-0 flex-1">
                      <p className={`text-[11px] font-bold uppercase tracking-wide ${cfg.tone}`}>{cfg.label}</p>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">{displayNoatumCode(s.item)}</span>
                        <span className="truncate text-xs text-slate-500 dark:text-slate-400">{s.item.descripcion}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
