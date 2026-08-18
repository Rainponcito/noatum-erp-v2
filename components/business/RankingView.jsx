import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import { Trophy, Users2, CircleDot, Package } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ChartPanel from '@/components/dashboard/ChartPanel';
import { CartesianGridThemed } from '@/components/dashboard/DashboardCharts';
import { actividadService } from '@/lib/services/actividadService';
import { ROLES, roleLabel } from '@/lib/permissions';
import { TURNO_INTEGRANTES } from '@/lib/turnosIntegrantes';
import { Download, Loader2 } from 'lucide-react';

// 'historico' no consulta la API en vivo: suma el histórico mensual del
// Excel (marzo en adelante) y arma el marcador con eso — los períodos en
// vivo solo pueden mirar hasta 30 días hacia atrás, y ahí la foto salía
// distinta a la del seguimiento completo.
const PERIODS = [
  { key: 'dia', label: 'Hoy' },
  { key: 'semana', label: 'Semana' },
  { key: 'mes', label: 'Mes' },
  { key: 'historico', label: 'Desde marzo' },
];

// Integrantes de cada cuadrilla, copiados tal cual de la hoja "Mapa
// Personas" del Excel de seguimiento (Bodega_HR_KPI_Turnos.xlsm) — la
// misma fuente del histórico mensual. Lista fija de referencia, igual que
// ese histórico: si alguien cambia de turno hay que actualizarla acá.
const TURNOS = {
  A: { label: 'Turno A', color: '#f59e0b', bg: 'bg-amber-500/10', text: 'text-amber-500', border: 'border-amber-500/20', integrantes: TURNO_INTEGRANTES.A },
  B: { label: 'Turno B', color: '#6366f1', bg: 'bg-indigo-500/10', text: 'text-indigo-500', border: 'border-indigo-500/20', integrantes: TURNO_INTEGRANTES.B },
};

// "Turno A" / "Turno B" son dos cuadrillas que rotan 8 días trabajando /
// 6 descansando (ver ANCLA_TURNO_A en la API) — no es turno día/noche.
function estadoTexto(estado) {
  if (!estado) return '';
  return estado.enTurno ? `En turno · día ${estado.dia} de ${estado.deDias}` : `Descansando · vuelve en ${estado.diasParaVolver} días`;
}

const ROLE_LABEL_STYLES = {
  admin: 'bg-red-500/10 text-red-500 border-red-500/20',
  operador: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
  preservacion: 'bg-violet-500/10 text-violet-500 border-violet-500/20',
  operador_grua: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
};

const MEDALS = ['🥇', '🥈', '🥉'];

// Cada etiqueta dice QUÉ se está contando — pedido expreso: "Chequeos:
// 54282" a secas se leía como 54 mil materiales chequeados. Recepciones,
// despachos y chequeos se cuentan POR GUÍA en todos los períodos (en
// vivo la API agrupa las líneas de una misma guía/PT en un solo evento,
// ver app/api/actividad/ranking/route.js; el histórico del Excel ya
// viene así); las cantidades en unidades van aparte, en QUANTITY_CHIPS.
const BREAKDOWN_CHIPS = [
  { key: 'recepciones', label: 'Recepciones (guías)' },
  { key: 'despachos', label: 'Despachos (guías)' },
  { key: 'materialesMovidos', label: 'Materiales movidos' },
  { key: 'protocolos', label: 'Protocolos' },
  { key: 'chequeos', label: 'Chequeos (guías)' },
  { key: 'cargaCamion', label: 'Carga camión' },
  { key: 'descargaCamion', label: 'Descarga camión' },
];

// Desglose por CANTIDAD (unidades sumadas de todas las líneas de
// material), no cantidad de operaciones — etiquetado como "unid." a
// propósito para que los totales grandes no se lean como cantidad de
// materiales o guías distintas. Colores propios (no los de Turno A/B ni
// el azul genérico de "puntos") para no mezclar dos dimensiones
// distintas en el mismo lenguaje visual.
const QUANTITY_CHIPS = [
  { key: 'cantidadRecibida', label: 'Recibido (unid.)', color: '#2a78d6' },
  { key: 'cantidadDespachada', label: 'Despachado (unid.)', color: '#eb6834' },
  { key: 'cantidadChequeada', label: 'Chequeado (unid.)', color: '#1baf7a' },
];

function formatCantidad(n) {
  // Número plano, redondeado y SIN separador de miles ni decimales
  // ("47316", nunca "47.316" ni "47.315,6") — pedido expreso: igual que
  // se ve la celda cruda en el Excel de seguimiento.
  return String(Math.round(Number(n) || 0));
}

// Fila de chips de cantidad — reutilizada por la tarjeta de turno, la de
// rol y la de persona, siempre con el mismo criterio: solo se muestran
// los valores > 0, cada uno con su punto de color fijo.
function QuantityChips({ stats }) {
  const visibles = QUANTITY_CHIPS.filter((c) => stats[c.key] > 0);
  if (!visibles.length) return null;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
      {visibles.map((c) => (
        <span key={c.key} className="flex items-center gap-1 text-[10px] font-semibold text-slate-450">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
          {c.label}: <span className="font-mono text-slate-600 dark:text-slate-300">{formatCantidad(stats[c.key])}</span>
        </span>
      ))}
    </div>
  );
}

function fechaCorta(iso) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
function mesCorto(ym) {
  const [, m] = ym.split('-');
  return MESES_CORTOS[Number(m) - 1] || ym;
}

// dataKey es 'Turno A' / 'Turno B' — se necesita la letra sola para ir a
// buscar el desglose por tipo de ese turno ese día (payload._raw.A/.B).
const TURNO_KEY_A_LETRA = { 'Turno A': 'A', 'Turno B': 'B' };

const DailyTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="dashboard-chart-tooltip-glass p-2.5 text-xs">
      <p className="font-bold text-slate-800 dark:text-slate-200 mb-1.5">{label}</p>
      <div className="space-y-2">
        {payload.map((item) => {
          const letra = TURNO_KEY_A_LETRA[item.dataKey];
          const raw = letra ? item.payload?._raw?.[letra] : null;
          const desglose = raw ? BREAKDOWN_CHIPS.filter((c) => raw[c.key] > 0) : [];
          return (
            <div key={item.dataKey}>
              <div className="flex items-center gap-4 justify-between">
                <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: item.fill }} />
                  {item.name}:
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{item.value} pts</span>
              </div>
              {desglose.length > 0 && (
                <div className="mt-0.5 pl-3 text-[10px] text-slate-450">
                  {desglose.map((c) => `${c.label}: ${raw[c.key]}`).join(' · ')}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const PersonaTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="dashboard-chart-tooltip-glass p-2.5 text-xs">
      <p className="font-bold text-slate-800 dark:text-slate-200 mb-1">{p.name}</p>
      <p className="font-mono font-bold text-blue-600 dark:text-blue-400">{p.puntos} pts</p>
    </div>
  );
};

// Las dos tarjetas se muestran siempre con el mismo tratamiento visual,
// sin destacar una por sobre la otra — esto es un resumen del aporte de
// cada turno, no un marcador de quién le va ganando a quién.
function TurnoCard({ turno, stats, estado }) {
  const t = TURNOS[turno];
  // El desglose por tipo (recepciones, despachos, chequeos, carga/
  // descarga, etc.) se ve completo para cualquier rol — es del equipo,
  // no de una persona, así que no hay nada que ocultar acá. Lo único
  // restringido es el detalle CON NOMBRE (porPersona, más abajo), que
  // solo llega en la respuesta del servidor si quien pregunta es Soporte.
  const chips = BREAKDOWN_CHIPS.filter((c) => stats[c.key] > 0);
  return (
    <Card padding="p-4 sm:p-5" rounded="rounded-2xl" shadow="shadow-none" className={`relative overflow-hidden border ${t.border}`}>
      <div className="flex items-center gap-3">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${t.bg} ${t.text} border ${t.border} font-mono text-lg font-extrabold`}>
          {turno}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-slate-800 dark:text-slate-200">{t.label}</p>
          <p className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide ${estado?.enTurno ? 'text-emerald-500' : 'text-slate-450'}`}>
            {estado?.enTurno && <CircleDot size={10} />}
            {estadoTexto(estado)}
          </p>
        </div>
      </div>
      <p className="mt-3 font-mono text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
        {stats.puntos}<span className="ml-1 text-xs font-bold text-slate-400">pts</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5">
        {chips.map((c) => (
          <span key={c.key} className="text-[10px] font-semibold text-slate-450">
            {c.label}: <span className="font-mono text-slate-600 dark:text-slate-300">{stats[c.key]}</span>
          </span>
        ))}
        {stats.total === 0 && <span className="text-[10px] font-semibold text-slate-400">Sin actividad todavía</span>}
      </div>
      <div className="mt-2">
        <QuantityChips stats={stats} />
      </div>
      {t.integrantes?.length > 0 && (
        <div className="mt-3 border-t border-slate-200/60 dark:border-slate-800/60 pt-2">
          <p className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Integrantes ({t.integrantes.length})</p>
          <p className="mt-0.5 text-[10px] font-semibold leading-relaxed text-slate-500 dark:text-slate-400">
            {t.integrantes.join(' · ')}
          </p>
        </div>
      )}
    </Card>
  );
}

// Avance por turno (A/B) — comparación de equipo, no de persona: la idea
// es motivar sin que nadie se sienta comparado uno a uno con un
// compañero. "Turno A/B" son dos cuadrillas que rotan 8 días trabajando
// / 6 descansando (no es turno día/noche) — a qué cuadrilla pertenece
// cada acción se calcula solo por la fecha (ver ANCLA_TURNO_A en
// app/api/actividad/ranking/route.js). Más abajo va también el ranking
// nombre por nombre con los puntos de cada persona, visible para todos.
export default function RankingView({ user, activitySignal, showToast }) {
  const [period, setPeriod] = useState('semana');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exportando, setExportando] = useState(false);
  // Histórico mensual: dato fijo (no vive del poll ni de activitySignal
  // como el resto de esta vista) — se carga una sola vez al entrar, ver
  // fetchHistorico más abajo.
  const [historico, setHistorico] = useState(null);
  // Filtro de mes del histórico: 'todos' o un 'YYYY-MM' puntual — con un
  // mes elegido, los charts y tablas de abajo muestran solo ese mes.
  const [mesFiltro, setMesFiltro] = useState('todos');
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await actividadService.getHistoricoMensual();
        if (mountedRef.current) setHistorico(res.meses || []);
      } catch {
        // Best-effort: si la tabla histórica todavía no existe (falta
        // correr la migración) o falla la consulta, esta sección
        // simplemente no aparece — nunca debe romper el resto de Avance
        // por Turno, que sí depende de datos en vivo.
        if (mountedRef.current) setHistorico([]);
      }
    })();
  }, []);

  // A diferencia del resto de la app (Materiales, Movimientos, etc., que
  // se mantienen al día solos vía useRealtimeSync), esta vista calcula un
  // resumen propio que no escuchaba Realtime para nada — quedaba
  // congelada en lo que había al entrar. `fetchRanking` queda estable
  // (useCallback) para poder llamarla tanto del efecto de carga/poll de
  // abajo como del efecto que reacciona a `activitySignal`.
  const fetchRanking = useCallback(async (isFirstLoad) => {
    if (isFirstLoad) { setLoading(true); setError(null); }
    try {
      // En "Desde marzo" el marcador sale del histórico, pero igual se pide
      // el ranking en vivo ('mes') para tener el estado de cada cuadrilla
      // (en turno / descansando), que siempre es el de hoy.
      const res = await actividadService.getRanking(period === 'historico' ? 'mes' : period);
      // El error solo se limpia cuando REALMENTE hay datos nuevos, nunca
      // antes de pedirlos — limpiarlo antes dejaba una fracción de
      // segundo con error=null Y data todavía vacía en cada reintento,
      // y el render de más abajo asumía que si no había error había
      // datos: reventaba con "Cannot read properties of undefined
      // (reading 'A')".
      if (mountedRef.current) { setData(res); setError(null); }
    } catch (err) {
      if (mountedRef.current) setError(err.message);
    } finally {
      if (mountedRef.current && isFirstLoad) setLoading(false);
    }
  }, [period]);

  // Carga inicial + poll cada 20s como red de respaldo (por si un evento
  // de Realtime puntual se perdiera) — mismo criterio que
  // POLL_FALLBACK_MS en useRealtimeSync.js, pero más espaciado porque
  // este cálculo agrega varias tablas y no hace falta tan seguido.
  useEffect(() => {
    fetchRanking(true);
    const interval = setInterval(() => fetchRanking(false), 20_000);
    return () => clearInterval(interval);
  }, [fetchRanking]);

  // `activitySignal` sube con cada recepción/despacho/chequeo/carga-
  // descarga real en cualquier dispositivo conectado (ver
  // useRealtimeSync.js) — al reaccionar acá, Avance por Turno se siente
  // tan instantáneo como el resto de la app, en vez de depender solo del
  // poll de arriba.
  const isFirstActivitySignal = useRef(true);
  useEffect(() => {
    if (isFirstActivitySignal.current) { isFirstActivitySignal.current = false; return; }
    fetchRanking(false);
  }, [activitySignal, fetchRanking]);

  // Exportar Excel: el archivo lo arma el servidor (mismos números que
  // esta pantalla, ver app/api/actividad/ranking/export/route.js) — acá
  // solo se pide como blob y se dispara la descarga, para poder mostrar
  // un error real si algo falla (a diferencia de navegar directo a la
  // URL, que no permite leer una respuesta de error JSON).
  const exportarExcel = async () => {
    if (exportando) return;
    setExportando(true);
    try {
      const res = await fetch(`/api/actividad/ranking/export?period=${encodeURIComponent(period)}`);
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
      a.download = match?.[1] || `avance-por-turno_${period}.xlsx`;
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

  const porTurno = data?.porTurno;
  const porDia = data?.porDia || [];
  const porPersona = data?.porPersona;
  const porRol = data?.porRol;

  // Marcador del período "Desde marzo": suma del histórico mensual del
  // Excel — recepciones/chequeos/despachos con sus cantidades. Puntaje = 1
  // punto por operación (mismo peso que en vivo); los tipos que el Excel
  // no registraba (reubicaciones, protocolos, carga/descarga de camión)
  // van en 0, no existen en ese seguimiento.
  const esHistorico = period === 'historico';
  const sumaHistoricoTurno = (letra) => {
    // Solo conteos POR GUÍA — las cantidades en unidades quedan en 0 a
    // propósito para que ni los chips ni el chart de "Cantidad movida"
    // aparezcan en este período: sumar pernos sueltos con viajes de
    // material a granel daba totales gigantes que no significaban nada.
    const acc = { recepciones: 0, despachos: 0, materialesMovidos: 0, protocolos: 0, chequeos: 0, cargaCamion: 0, descargaCamion: 0, cantidadRecibida: 0, cantidadDespachada: 0, cantidadChequeada: 0 };
    for (const m of historico || []) {
      const s = m[letra];
      if (!s) continue;
      acc.recepciones += s.recepciones || 0;
      acc.chequeos += s.chequeos || 0;
      acc.despachos += s.despachos || 0;
    }
    const puntos = acc.recepciones + acc.chequeos + acc.despachos;
    return { ...acc, total: puntos, puntos };
  };
  const porTurnoVista = esHistorico
    ? { A: sumaHistoricoTurno('A'), B: sumaHistoricoTurno('B') }
    : porTurno;

  const sinActividad = !!porTurnoVista && porTurnoVista.A.total === 0 && porTurnoVista.B.total === 0;
  const dailyChartData = porDia.map((d) => ({ fecha: fechaCorta(d.fecha), 'Turno A': d.A.puntos, 'Turno B': d.B.puntos, _raw: d }));
  const personaChartData = (porPersona || []).slice(0, 8).map((r) => ({ name: r.name, puntos: r.puntos }));
  const rolChartData = (porRol || []).map((r) => ({ name: roleLabel(r.role), puntos: r.puntos }));
  // Volumen real (unidades), no cantidad de operaciones — mismo desglose
  // que QuantityChips, en formato de barras agrupadas para comparar
  // Recibido/Despachado/Chequeado de un vistazo.
  const cantidadChartData = porTurnoVista
    ? [
        { turno: 'Turno A', Recibido: porTurnoVista.A.cantidadRecibida, Despachado: porTurnoVista.A.cantidadDespachada, Chequeado: porTurnoVista.A.cantidadChequeada },
        { turno: 'Turno B', Recibido: porTurnoVista.B.cantidadRecibida, Despachado: porTurnoVista.B.cantidadDespachada, Chequeado: porTurnoVista.B.cantidadChequeada },
      ]
    : [];
  const hayCantidad = cantidadChartData.some((d) => d.Recibido > 0 || d.Despachado > 0 || d.Chequeado > 0);

  // Histórico mensual (marzo en adelante) — un chart por categoría
  // (Recepción/Chequeo/Despacho), cada uno con la cantidad real de cada
  // turno mes a mes. Dato fijo importado una sola vez (ver
  // supabase/migrations/2026_avance_turno_historico.sql), separado del
  // resto de esta vista que sí lee movimientos en vivo.
  const mesesDisponibles = (historico || []).map((m) => m.mes);
  const historicoFiltrado = mesFiltro === 'todos'
    ? (historico || [])
    : (historico || []).filter((m) => m.mes === mesFiltro);
  // Todo POR GUÍA (pedido expreso): los charts y tablas muestran cuántas
  // guías hizo cada turno, nunca la suma de unidades — esos totales de
  // unidades mezclaban cosas incomparables (pernos sueltos con viajes de
  // material a granel) y daban números gigantes que no le decían nada a
  // nadie.
  const historicoChartData = {
    recepcion: historicoFiltrado.map((m) => ({ mes: mesCorto(m.mes), 'Turno A': m.A?.recepciones || 0, 'Turno B': m.B?.recepciones || 0 })),
    chequeo: historicoFiltrado.map((m) => ({ mes: mesCorto(m.mes), 'Turno A': m.A?.chequeos || 0, 'Turno B': m.B?.chequeos || 0 })),
    despacho: historicoFiltrado.map((m) => ({ mes: mesCorto(m.mes), 'Turno A': m.A?.despachos || 0, 'Turno B': m.B?.despachos || 0 })),
  };
  const hayHistorico = (historico || []).length > 0;
  // Total (suma de todos los meses) y promedio mensual por turno — mismo
  // dato que ya está en el chart, pero como número exacto en vez de solo
  // la altura de una barra, más una fila de cierre que el chart solo no
  // puede dar.
  const totalesHistorico = (rows) => {
    const totalA = rows.reduce((acc, r) => acc + r['Turno A'], 0);
    const totalB = rows.reduce((acc, r) => acc + r['Turno B'], 0);
    const n = rows.length || 1;
    return { totalA, totalB, promedioA: totalA / n, promedioB: totalB / n };
  };

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full">
      <PageHeader
        eyebrow="Actividad del equipo"
        title="Avance por Turno"
        subtitle="Cuánto aportó cada turno (rotación 8x6) — un resumen del trabajo del equipo, no una competencia."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-850 border border-slate-200 dark:border-slate-800/80 shrink-0" role="group">
              {PERIODS.filter((p) => p.key !== 'historico' || hayHistorico).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriod(p.key)}
                  className={`px-3 py-1.5 text-xs font-bold transition-all rounded-md cursor-pointer ${
                    period === p.key
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={exportarExcel}
              disabled={exportando || loading || !!error}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-600 dark:text-emerald-400 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer shrink-0"
              title="Descargar un reporte Excel de este período"
            >
              {exportando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              {exportando ? 'Generando…' : 'Exportar Excel'}
            </button>
          </div>
        }
      />

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm font-semibold text-slate-500 dark:text-slate-400">
          Calculando avance…
        </div>
      ) : error ? (
        <EmptyState icon={Trophy} title="No se pudo cargar el avance por turno" subtitle={error} />
      ) : !porTurnoVista ? (
        <EmptyState icon={Trophy} title="No se pudo cargar el avance por turno" subtitle="Todavía no hay datos disponibles — prueba de nuevo en un momento." />
      ) : sinActividad ? (
        <EmptyState icon={Trophy} title="Todavía no hay actividad en este período" subtitle="El marcador se arma solo, a medida que se registran recepciones, despachos, reubicaciones y protocolos." />
      ) : (
        <>
          {esHistorico && (
            <p className="text-[11px] font-semibold text-slate-450">
              Acumulado desde marzo 2026 según el seguimiento histórico — todo contado por guía: una guía con muchos ítems cuenta 1, y cada guía vale 1 punto. Las secciones en vivo de más abajo no aplican a este período.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 anim-stagger">
            <TurnoCard turno="A" stats={porTurnoVista.A} estado={data?.estado?.A} />
            <TurnoCard turno="B" stats={porTurnoVista.B} estado={data?.estado?.B} />
          </div>

          {!esHistorico && dailyChartData.length > 1 && (
            <ChartPanel title="Avance día a día" subtitle="Puntos por turno, por fecha" isEmpty={false} height={240}>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={dailyChartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGridThemed />
                  <XAxis dataKey="fecha" tick={{ fontSize: 10, fontWeight: '600', fill: '#64748b' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10, fontWeight: '500', fill: '#64748b' }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip content={<DailyTooltip />} cursor={{ fill: 'rgba(100,116,139,0.05)' }} />
                  <Legend wrapperStyle={{ fontSize: 11, fontWeight: 700 }} iconType="circle" iconSize={8} />
                  <Bar dataKey="Turno A" fill={TURNOS.A.color} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="Turno B" fill={TURNOS.B.color} radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>
          )}

          {/* Volumen real (unidades recibidas/despachadas/chequeadas), no
              cantidad de operaciones — desglose pedido aparte del
              puntaje, mismo criterio de equipo (nunca nombre por
              nombre acá). */}
          {hayCantidad && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-5">
                <Package size={16} className="text-slate-450" />
                <p className="text-xs font-extrabold uppercase tracking-wide text-slate-450">Cantidad movida por turno</p>
              </div>
              <ChartPanel title="Unidades por turno" subtitle="Suma de unidades de todas las líneas de material (un ítem con 500 unidades suma 500) — no son materiales ni guías distintas" isEmpty={false} height={220}>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={cantidadChartData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGridThemed />
                    <XAxis dataKey="turno" tick={{ fontSize: 10, fontWeight: '600', fill: '#64748b' }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 10, fontWeight: '500', fill: '#64748b' }} tickLine={false} axisLine={false} />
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
                                  <span className="font-mono font-bold text-slate-900 dark:text-white">{formatCantidad(item.value)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      }}
                      cursor={{ fill: 'rgba(100,116,139,0.05)' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11, fontWeight: 700 }} iconType="circle" iconSize={8} />
                    {QUANTITY_CHIPS.map((c) => (
                      <Bar key={c.key} dataKey={c.label} fill={c.color} radius={[4, 4, 0, 0]} maxBarSize={40} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </ChartPanel>
            </div>
          )}

          {/* Histórico mensual — dato fijo importado una sola vez desde
              el seguimiento que se llevaba en paralelo, separado del
              resto de la vista (que lee movimientos en vivo). Un chart
              por categoría, mes a mes, para poder ver la evolución real
              sin tener que sumar planillas a mano. */}
          {hayHistorico && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-5">
                <Trophy size={16} className="text-slate-450" />
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wide text-slate-450">Histórico mensual</p>
                  <p className="text-[10px] font-semibold text-slate-400">Referencia de meses anteriores — no se actualiza sola, no forma parte del puntaje en vivo de arriba.</p>
                </div>
              </div>

              {/* Filtro de mes: "Todos" muestra la evolución completa;
                  un mes puntual deja los tres paneles solo con ese mes,
                  para leer sus números sin el ruido del resto. */}
              <div className="flex flex-wrap gap-1.5">
                {['todos', ...mesesDisponibles].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMesFiltro(m)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      mesFiltro === m
                        ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {m === 'todos' ? 'Todos los meses' : mesCorto(m)}
                  </button>
                ))}
              </div>

              {[
                { key: 'recepcion', title: 'Recepciones por mes', subtitle: 'Guías recepcionadas por cada turno' },
                { key: 'chequeo', title: 'Chequeos por mes', subtitle: 'Guías chequeadas por cada turno' },
                { key: 'despacho', title: 'Despachos por mes', subtitle: 'Guías despachadas por cada turno' },
              ].map((cfg) => {
                const rows = historicoChartData[cfg.key];
                const { totalA, totalB, promedioA, promedioB } = totalesHistorico(rows);
                return (
                  <ChartPanel key={cfg.key} title={cfg.title} subtitle={cfg.subtitle} isEmpty={false} height={200}>
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={rows} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGridThemed />
                        <XAxis dataKey="mes" tick={{ fontSize: 10, fontWeight: '600', fill: '#64748b' }} tickLine={false} axisLine={false} />
                        <YAxis tick={{ fontSize: 10, fontWeight: '500', fill: '#64748b' }} tickLine={false} axisLine={false} />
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
                                      <span className="font-mono font-bold text-slate-900 dark:text-white">{formatCantidad(item.value)}</span>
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

                    {/* Los números exactos mes a mes, más el total y el
                        promedio mensual de todo el período — el chart de
                        arriba da la forma general, esto da la cifra
                        precisa sin tener que pasar el mouse por cada
                        barra. Tabla propia (no el Table/THead/TBody
                        compartido): ese componente fuerza padding grande
                        y centrado en todas sus celdas vía !important,
                        pensado para grillas de datos completas, no para
                        un resumen chico de 3 columnas alineado a la
                        derecha. */}
                    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full min-w-[280px] border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                            <th className="px-3 py-2 text-left font-sans font-extrabold text-slate-600 dark:text-slate-300">Mes</th>
                            <th className="px-3 py-2 text-right font-sans font-extrabold" style={{ color: TURNOS.A.color }}>Turno A</th>
                            <th className="px-3 py-2 text-right font-sans font-extrabold" style={{ color: TURNOS.B.color }}>Turno B</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                          {rows.map((r) => (
                            <tr key={r.mes}>
                              <td className="px-3 py-1.5 font-sans font-semibold text-slate-700 dark:text-slate-300">{r.mes}</td>
                              <td className="px-3 py-1.5 text-right font-mono text-slate-800 dark:text-slate-200">{formatCantidad(r['Turno A'])}</td>
                              <td className="px-3 py-1.5 text-right font-mono text-slate-800 dark:text-slate-200">{formatCantidad(r['Turno B'])}</td>
                            </tr>
                          ))}
                          {/* Con un solo mes filtrado, Total y Promedio
                              serían la misma fila repetida — solo
                              aportan viendo todos los meses juntos. */}
                          {rows.length > 1 && (
                            <>
                              <tr className="border-t-2 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                                <td className="px-3 py-1.5 font-sans font-extrabold text-slate-800 dark:text-slate-100">Total</td>
                                <td className="px-3 py-1.5 text-right font-mono font-extrabold text-slate-900 dark:text-white">{formatCantidad(totalA)}</td>
                                <td className="px-3 py-1.5 text-right font-mono font-extrabold text-slate-900 dark:text-white">{formatCantidad(totalB)}</td>
                              </tr>
                              <tr>
                                <td className="px-3 py-1.5 font-sans font-semibold text-slate-450">Promedio/mes</td>
                                <td className="px-3 py-1.5 text-right font-mono text-slate-450">{formatCantidad(promedioA)}</td>
                                <td className="px-3 py-1.5 text-right font-mono text-slate-450">{formatCantidad(promedioB)}</td>
                              </tr>
                            </>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </ChartPanel>
                );
              })}
            </div>
          )}

          {/* Por rol (equipo, no persona) — se ve para cualquiera MENOS
              Soporte, que ya tiene el detalle con nombre (más abajo) y no
              necesita además el agregado por rol. Para el resto muestra el
              aporte de Operador, Operador de Grúa, Preservación, etc., sin
              decir quién hizo qué puntualmente. */}
          {!esHistorico && user?.role !== ROLES.SOPORTE && rolChartData.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-5">
                <Users2 size={16} className="text-slate-450" />
                <p className="text-xs font-extrabold uppercase tracking-wide text-slate-450">Avance por rol</p>
              </div>
              <ChartPanel title="Puntaje por rol" subtitle="Recepción/despacho/reubicación = 1 pt · protocolo finalizado = 3 pts" isEmpty={false} height={Math.max(120, rolChartData.length * 40)}>
                <ResponsiveContainer width="100%" height={Math.max(120, rolChartData.length * 40)}>
                  <BarChart data={rolChartData} layout="vertical" margin={{ top: 4, right: 16, left: 15, bottom: 0 }}>
                    <CartesianGridThemed />
                    <XAxis type="number" tick={{ fontSize: 10, fontWeight: '500', fill: '#64748b' }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 10, fontWeight: '600', fill: '#64748b' }} tickLine={false} axisLine={false} />
                    <Tooltip content={<PersonaTooltip />} cursor={{ fill: 'rgba(100,116,139,0.05)' }} />
                    <Bar dataKey="puntos" name="Puntos" radius={[0, 4, 4, 0]} fill="#3b82f6" maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartPanel>
              <div className="space-y-2">
                {porRol.map((r) => (
                  <Card key={r.role} padding="p-3 sm:p-3.5" rounded="rounded-xl" shadow="shadow-none" className="flex items-center gap-3">
                    <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${ROLE_LABEL_STYLES[r.role] || 'bg-slate-500/10 text-slate-500 border-slate-500/20'}`}>
                      {roleLabel(r.role)}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                        {BREAKDOWN_CHIPS.filter((c) => r[c.key] > 0).map((c) => (
                          <span key={c.key} className="text-[10px] font-semibold text-slate-450">
                            {c.label}: <span className="font-mono text-slate-600 dark:text-slate-300">{r[c.key]}</span>
                          </span>
                        ))}
                      </div>
                      <QuantityChips stats={r} />
                    </div>
                    <p className="shrink-0 font-mono text-base font-extrabold text-blue-600 dark:text-blue-400">{r.puntos}<span className="text-[10px] font-bold text-slate-400 ml-0.5">pts</span></p>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {!esHistorico && porPersona && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-5">
                <Users2 size={16} className="text-slate-450" />
                <p className="text-xs font-extrabold uppercase tracking-wide text-slate-450">Ranking por persona</p>
              </div>

              {personaChartData.length > 0 && (
                <ChartPanel title="Top puntaje individual" subtitle="Recepción/despacho/reubicación = 1 pt · protocolo finalizado = 3 pts" isEmpty={false} height={Math.max(160, personaChartData.length * 34)}>
                  <ResponsiveContainer width="100%" height={Math.max(160, personaChartData.length * 34)}>
                    <BarChart data={personaChartData} layout="vertical" margin={{ top: 4, right: 16, left: 15, bottom: 0 }}>
                      <CartesianGridThemed />
                      <XAxis type="number" tick={{ fontSize: 10, fontWeight: '500', fill: '#64748b' }} tickLine={false} axisLine={false} allowDecimals={false} />
                      <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 9, fontWeight: '600', fill: '#64748b' }} tickLine={false} axisLine={false} />
                      <Tooltip content={<PersonaTooltip />} cursor={{ fill: 'rgba(100,116,139,0.05)' }} />
                      <Bar dataKey="puntos" name="Puntos" radius={[0, 4, 4, 0]} fill="#3b82f6" maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartPanel>
              )}

              <div className="space-y-2.5 anim-stagger">
                {porPersona.map((r, i) => (
                  <Card key={r.username} padding="p-3.5 sm:p-4" rounded="rounded-xl" shadow="shadow-none" className={`flex items-center gap-3 ${r.username === user?.username ? 'border-blue-300 dark:border-blue-700' : ''}`}>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center text-lg font-black text-slate-400 dark:text-slate-500">
                      {MEDALS[i] || <span className="text-sm font-mono">#{i + 1}</span>}
                    </div>
                    <div className="relative shrink-0">
                      {r.avatar ? (
                        <img src={r.avatar} alt={r.name} className="h-9 w-9 rounded-full object-cover" />
                      ) : (
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-200 dark:bg-slate-800 text-xs font-black text-slate-600 dark:text-slate-300">
                          {String(r.name).slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200">
                          {r.name}{r.username === user?.username ? ' (tú)' : ''}
                        </p>
                        {r.role && (
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${ROLE_LABEL_STYLES[r.role] || 'bg-slate-500/10 text-slate-500 border-slate-500/20'}`}>
                            {roleLabel(r.role)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                        {BREAKDOWN_CHIPS.filter((c) => r[c.key] > 0).map((c) => (
                          <span key={c.key} className="text-[10px] font-semibold text-slate-450">
                            {c.label}: <span className="font-mono text-slate-600 dark:text-slate-300">{r[c.key]}</span>
                          </span>
                        ))}
                      </div>
                      <div className="mt-0.5">
                        <QuantityChips stats={r} />
                      </div>
                    </div>
                    <p className="shrink-0 font-mono text-lg font-extrabold text-blue-600 dark:text-blue-400">{r.puntos}<span className="text-[10px] font-bold text-slate-400 ml-0.5">pts</span></p>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
