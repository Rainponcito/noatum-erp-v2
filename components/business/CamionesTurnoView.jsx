import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import { Truck, Search, ChevronDown, CalendarDays, TrendingUp, Download, Loader2 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ChartPanel from '@/components/dashboard/ChartPanel';
import KpiCard from '@/components/dashboard/KpiCard';
import { CartesianGridThemed } from '@/components/dashboard/DashboardCharts';
import { actividadService } from '@/lib/services/actividadService';

// Turno A/B acá es el grupo de WhatsApp de origen ("Recepción Turno A" /
// "Recepción Turno B"), NO la rotación 8x6 que usa Avance por Turno (ver
// ANCLA_TURNO_A en app/api/actividad/ranking/route.js) — mismos colores
// que esa vista solo para no introducir un tercer lenguaje visual.
const TURNOS = {
  A: { label: 'Turno A', color: '#f59e0b', bg: 'bg-amber-500/10', text: 'text-amber-500', border: 'border-amber-500/20' },
  B: { label: 'Turno B', color: '#6366f1', bg: 'bg-indigo-500/10', text: 'text-indigo-500', border: 'border-indigo-500/20' },
};

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function mesLabel(ym) {
  const [y, m] = ym.split('-');
  return `${MESES[Number(m) - 1] || ym} ${y}`;
}
function mesCorto(ym) {
  const [, m] = ym.split('-');
  return MESES_CORTOS[Number(m) - 1] || ym;
}
function fechaCorta(iso) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
function normalizar(s) {
  return (s || '').toString().toLowerCase();
}

const TurnoBadge = ({ turno }) => {
  const t = TURNOS[turno];
  if (!t) return null;
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-md ${t.bg} ${t.text} border ${t.border} px-1.5 py-0.5 font-mono text-[10px] font-extrabold`}>
      {turno}
    </span>
  );
};

// Un mes del acordeón — abierto vía CSS grid 0fr→1fr (animatable sin
// conocer el alto del contenido de antemano) en vez de max-height fijo o
// desmontar/montar la tabla, que se veía brusco al tener listas largas.
function MesAcordeon({ grupo, abierto, onToggle }) {
  const totalA = grupo.registros.filter((r) => r.turno === 'A').length;
  const totalB = grupo.registros.filter((r) => r.turno === 'B').length;
  return (
    <Card padding="p-0" rounded="rounded-xl" shadow="shadow-none" className="overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <CalendarDays size={16} className="shrink-0 text-slate-450" />
          <p className="truncate text-sm font-extrabold text-slate-800 dark:text-slate-200">{mesLabel(grupo.mes)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {totalA > 0 && (
            <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
              A: {totalA}
            </span>
          )}
          {totalB > 0 && (
            <span className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400">
              B: {totalB}
            </span>
          )}
          <span className="hidden sm:inline text-[10px] font-bold text-slate-450">{grupo.registros.length} camiones</span>
          <ChevronDown size={16} className={`text-slate-400 transition-transform duration-300 ${abierto ? 'rotate-180' : ''}`} />
        </div>
      </button>
      <div className="grid transition-[grid-template-rows] duration-300 ease-in-out" style={{ gridTemplateRows: abierto ? '1fr' : '0fr' }}>
        <div className="overflow-hidden">
          <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[560px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                  <th className="px-3 py-2 text-left font-sans font-extrabold text-slate-600 dark:text-slate-300">Fecha</th>
                  <th className="px-3 py-2 text-left font-sans font-extrabold text-slate-600 dark:text-slate-300">Turno</th>
                  <th className="px-3 py-2 text-left font-sans font-extrabold text-slate-600 dark:text-slate-300">Patente</th>
                  <th className="px-3 py-2 text-left font-sans font-extrabold text-slate-600 dark:text-slate-300">Conductor</th>
                  <th className="px-3 py-2 text-left font-sans font-extrabold text-slate-600 dark:text-slate-300">Proveedor</th>
                  <th className="px-3 py-2 text-left font-sans font-extrabold text-slate-600 dark:text-slate-300">Guía</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {grupo.registros.map((r, i) => (
                  <tr key={`${r.fecha}-${r.turno}-${r.patente}-${r.guia}-${i}`}>
                    <td className="whitespace-nowrap px-3 py-1.5 font-mono text-slate-700 dark:text-slate-300">{fechaCorta(r.fecha)}</td>
                    <td className="px-3 py-1.5"><TurnoBadge turno={r.turno} /></td>
                    <td className="whitespace-nowrap px-3 py-1.5 font-mono font-bold text-slate-800 dark:text-slate-200">{r.patente || '—'}</td>
                    <td className="px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-300">{r.conductor || '—'}</td>
                    <td className="px-3 py-1.5 text-slate-500 dark:text-slate-400">{r.proveedor || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-1.5 font-mono text-slate-450">{r.guia || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Card>
  );
}

// Camiones recepcionados por turno (marzo en adelante) — dato fijo
// importado una sola vez desde los grupos de WhatsApp de recepción (ver
// supabase/migrations/2026_camiones_recepcion_historico.sql), mismo
// criterio que el histórico mensual de Avance por Turno: nunca se
// recalcula solo, no vive de movimientos en vivo.
export default function CamionesTurnoView({ showToast }) {
  const [camiones, setCamiones] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [turnoFiltro, setTurnoFiltro] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  const [mesesAbiertos, setMesesAbiertos] = useState(() => new Set());
  const [exportando, setExportando] = useState(false);
  const abrioInicialRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await actividadService.getCamiones();
        if (mountedRef.current) setCamiones(res.camiones || []);
      } catch (err) {
        if (mountedRef.current) setError(err.message);
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    })();
  }, []);

  // Exportar Excel: el archivo lo arma el servidor con TODOS los
  // registros (sin aplicar búsqueda/filtro de turno de la pantalla —
  // mismo criterio que "Desde marzo" en Avance por Turno, un reporte
  // completo para archivar, no un recorte de lo que se está mirando en
  // ese momento). Se pide como blob (no navegando directo a la URL) para
  // poder mostrar un error real si el servidor responde 404/500.
  const exportarExcel = async () => {
    if (exportando) return;
    setExportando(true);
    try {
      const res = await fetch('/api/actividad/camiones/export');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudo generar el Excel.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      a.href = url;
      a.download = match?.[1] || 'camiones-por-turno.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setExportando(false);
    }
  };

  const filtrados = useMemo(() => {
    if (!camiones) return [];
    const q = normalizar(busqueda).trim();
    return camiones.filter((c) => {
      if (turnoFiltro !== 'todos' && c.turno !== turnoFiltro) return false;
      if (!q) return true;
      return (
        normalizar(c.patente).includes(q) ||
        normalizar(c.conductor).includes(q) ||
        normalizar(c.proveedor).includes(q) ||
        normalizar(c.guia).includes(q)
      );
    });
  }, [camiones, turnoFiltro, busqueda]);

  const porMes = useMemo(() => {
    const map = new Map();
    for (const c of filtrados) {
      const ym = c.fecha.slice(0, 7);
      if (!map.has(ym)) map.set(ym, { mes: ym, registros: [] });
      map.get(ym).registros.push(c);
    }
    return [...map.values()]
      .sort((a, b) => b.mes.localeCompare(a.mes))
      .map((g) => ({ ...g, registros: [...g.registros].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.patente.localeCompare(b.patente)) }));
  }, [filtrados]);

  // Al cargar, el mes más reciente arranca abierto (el resto colapsado)
  // — evita una lista enorme de entrada sin dejar la sección vacía.
  useEffect(() => {
    if (abrioInicialRef.current || !camiones) return;
    abrioInicialRef.current = true;
    if (camiones.length > 0) {
      const ultimoMes = camiones.reduce((max, c) => (c.fecha.slice(0, 7) > max ? c.fecha.slice(0, 7) : max), '');
      setMesesAbiertos(new Set([ultimoMes]));
    }
  }, [camiones]);

  const buscando = busqueda.trim().length > 0;
  const toggleMes = (ym) => {
    setMesesAbiertos((prev) => {
      const next = new Set(prev);
      if (next.has(ym)) next.delete(ym); else next.add(ym);
      return next;
    });
  };

  const kpis = useMemo(() => {
    const total = filtrados.length;
    const totalA = filtrados.filter((c) => c.turno === 'A').length;
    const totalB = filtrados.filter((c) => c.turno === 'B').length;
    const dias = new Set(filtrados.map((c) => c.fecha)).size;
    const promedioDiario = dias ? total / dias : 0;
    return { total, totalA, totalB, dias, promedioDiario };
  }, [filtrados]);

  const chartData = useMemo(
    () => [...porMes].reverse().map((g) => ({
      mes: mesCorto(g.mes),
      'Turno A': g.registros.filter((r) => r.turno === 'A').length,
      'Turno B': g.registros.filter((r) => r.turno === 'B').length,
    })),
    [porMes]
  );

  const sinDatos = !loading && !error && (camiones || []).length === 0;
  const sinResultados = !loading && !error && !sinDatos && filtrados.length === 0;

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full">
      <PageHeader
        eyebrow="Recepción de camiones"
        title="Camiones por Turno"
        subtitle="Camiones recepcionados desde marzo 2026, por turno — extraídos del registro diario de WhatsApp de cada cuadrilla."
        actions={
          !sinDatos && (
            <button
              type="button"
              onClick={exportarExcel}
              disabled={exportando || loading}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-600 dark:text-emerald-400 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer shrink-0"
              title="Descargar un reporte Excel completo"
            >
              {exportando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              {exportando ? 'Generando…' : 'Exportar Excel'}
            </button>
          )
        }
      />

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm font-semibold text-slate-500 dark:text-slate-400">
          Cargando camiones…
        </div>
      ) : error ? (
        <EmptyState icon={Truck} title="No se pudo cargar el registro de camiones" subtitle={error} />
      ) : sinDatos ? (
        <EmptyState
          icon={Truck}
          title="Todavía no hay datos cargados"
          subtitle="Falta correr la migración del histórico de camiones en la base de datos."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 anim-stagger">
            <KpiCard label="Total camiones" value={kpis.total} icon={Truck} tone="blue" />
            <KpiCard label="Turno A" value={kpis.totalA} icon={Truck} tone="amber" />
            <KpiCard label="Turno B" value={kpis.totalB} icon={Truck} tone="purple" />
            <KpiCard label="Promedio diario" value={Number(kpis.promedioDiario.toFixed(1))} suffix="camiones/día" icon={TrendingUp} tone="emerald" secondaryLabel={`${kpis.dias} días con registro`} />
          </div>

          {chartData.length > 1 && (
            <ChartPanel title="Camiones por mes" subtitle="Cantidad recepcionada por cada turno, mes a mes" isEmpty={false} height={240}>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={chartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGridThemed />
                  <XAxis dataKey="mes" tick={{ fontSize: 10, fontWeight: '600', fill: '#64748b' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10, fontWeight: '500', fill: '#64748b' }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      return (
                        <div className="dashboard-chart-tooltip-glass p-2.5 text-xs">
                          <p className="font-bold text-slate-800 dark:text-slate-200 mb-1.5">{label}</p>
                          <div className="space-y-1">
                            {payload.map((item) => (
                              <div key={item.dataKey} className="flex items-center gap-4 justify-between">
                                <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: item.fill }} />
                                  {item.name}:
                                </span>
                                <span className="font-mono font-bold text-slate-900 dark:text-white">{item.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }}
                    cursor={{ fill: 'rgba(100,116,139,0.05)' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, fontWeight: 700 }} iconType="circle" iconSize={8} />
                  <Bar dataKey="Turno A" fill={TURNOS.A.color} radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="Turno B" fill={TURNOS.B.color} radius={[4, 4, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>
          )}

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200 dark:border-slate-800 pt-5">
            <div className="relative flex-1 sm:max-w-xs">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar patente, guía, conductor o proveedor…"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-2 pl-8 pr-3 text-xs font-semibold text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div className="inline-flex shrink-0 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-850 border border-slate-200 dark:border-slate-800/80" role="group">
              {[{ key: 'todos', label: 'Todos' }, { key: 'A', label: 'Turno A' }, { key: 'B', label: 'Turno B' }].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTurnoFiltro(t.key)}
                  className={`px-3 py-1.5 text-xs font-bold transition-all rounded-md cursor-pointer ${
                    turnoFiltro === t.key
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {sinResultados ? (
            <EmptyState icon={Search} title="Sin resultados" subtitle="Prueba con otra patente, guía, conductor, proveedor o turno." />
          ) : (
            <div className="space-y-2.5 anim-stagger">
              {porMes.map((g) => (
                <MesAcordeon key={g.mes} grupo={g} abierto={buscando || mesesAbiertos.has(g.mes)} onToggle={() => toggleMes(g.mes)} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
