import React, { useEffect, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import { Trophy, CircleDot } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ChartPanel from '@/components/dashboard/ChartPanel';
import { CartesianGridThemed } from '@/components/dashboard/DashboardCharts';
import { actividadService } from '@/lib/services/actividadService';
import { TURNO_INTEGRANTES } from '@/lib/turnosIntegrantes';
import { Download, Loader2 } from 'lucide-react';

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

// Cada etiqueta dice QUÉ se está contando — pedido expreso: "Chequeos:
// 54282" a secas se leía como 54 mil materiales chequeados. Todo se
// cuenta POR GUÍA (el histórico del Excel ya viene así).
const BREAKDOWN_CHIPS = [
  { key: 'recepciones', label: 'Recepciones (guías)' },
  { key: 'despachos', label: 'Despachos (guías)' },
  { key: 'chequeos', label: 'Chequeos (guías)' },
];

function formatCantidad(n) {
  // Número plano, redondeado y SIN separador de miles ni decimales
  // ("47316", nunca "47.316" ni "47.315,6") — pedido expreso: igual que
  // se ve la celda cruda en el Excel de seguimiento.
  return String(Math.round(Number(n) || 0));
}

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
function mesCorto(ym) {
  const [, m] = ym.split('-');
  return MESES_CORTOS[Number(m) - 1] || ym;
}

// La tarjeta de cada turno — comparación de equipo, no de persona: la
// idea es motivar sin que nadie se sienta comparado uno a uno con un
// compañero.
function TurnoCard({ turno, stats, estado }) {
  const t = TURNOS[turno];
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
        {stats.puntos === 0 && <span className="text-[10px] font-semibold text-slate-400">Sin actividad todavía</span>}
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

// Histórico de Turnos — cuánto aportó cada cuadrilla (A/B) desde marzo,
// según el seguimiento mensual que se llevaba en paralelo (ver
// supabase/migrations/2026_avance_turno_historico.sql). El día a día "en
// vivo" (hoy) ya no vive acá — se mudó a Torre de Control, que se
// actualiza sola y no necesitaba un selector de Hoy/Semana/Mes que
// terminaba mostrando casi lo mismo dos veces.
export default function RankingView({ showToast }) {
  const [historico, setHistorico] = useState(null);
  const [estado, setEstado] = useState(null);
  const [exportando, setExportando] = useState(false);
  // Filtro de mes: 'todos' o un 'YYYY-MM' puntual — con un mes elegido,
  // los charts y tablas de abajo muestran solo ese mes.
  const [mesFiltro, setMesFiltro] = useState('todos');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await actividadService.getHistoricoMensual();
        if (!cancelled) setHistorico(res.meses || []);
      } catch {
        // Best-effort: si la tabla histórica todavía no existe (falta
        // correr la migración) o falla la consulta, la vista muestra el
        // estado vacío en vez de romper.
        if (!cancelled) setHistorico([]);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Estado de cada cuadrilla (en turno / descansando) — pura matemática
    // de fechas, no depende del histórico ni de ningún movimiento en
    // vivo, así que alcanza con pedirla una sola vez al entrar.
    (async () => {
      try {
        const res = await actividadService.getTurnoActual();
        if (!cancelled) setEstado(res);
      } catch {
        // Decorativo (badge "en turno/descansando") — si falla, la
        // tarjeta de turno simplemente no muestra esa línea.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Exportar Excel: el archivo lo arma el servidor (mismos números que
  // esta pantalla, ver app/api/actividad/ranking/export/route.js) — acá
  // solo se pide como blob y se dispara la descarga, para poder mostrar
  // un error real si algo falla (a diferencia de navegar directo a la
  // URL, que no permite leer una respuesta de error JSON).
  const exportarExcel = async () => {
    if (exportando) return;
    setExportando(true);
    try {
      const res = await fetch('/api/actividad/ranking/export?period=historico');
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
      a.download = match?.[1] || 'historico-de-turnos.xlsx';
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

  // Marcador desde marzo: suma del histórico mensual del Excel —
  // recepciones/chequeos/despachos. Puntaje = 1 punto por guía; los
  // tipos que el Excel no registraba (reubicaciones, protocolos, carga/
  // descarga de camión) no existen en este seguimiento.
  const sumaHistoricoTurno = (letra) => {
    const acc = { recepciones: 0, despachos: 0, chequeos: 0 };
    for (const m of historico || []) {
      const s = m[letra];
      if (!s) continue;
      acc.recepciones += s.recepciones || 0;
      acc.chequeos += s.chequeos || 0;
      acc.despachos += s.despachos || 0;
    }
    const puntos = acc.recepciones + acc.chequeos + acc.despachos;
    return { ...acc, puntos };
  };
  const porTurno = { A: sumaHistoricoTurno('A'), B: sumaHistoricoTurno('B') };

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

  const loading = historico === null;

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full">
      <PageHeader
        eyebrow="Actividad del equipo"
        title="Histórico de Turnos"
        subtitle="Cuánto aportó cada turno (rotación 8x6) desde marzo — el día de hoy en vivo se mira en Torre de Control."
        actions={
          !loading && hayHistorico ? (
            <button
              type="button"
              onClick={exportarExcel}
              disabled={exportando}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-600 dark:text-emerald-400 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer shrink-0"
              title="Descargar el reporte completo en Excel"
            >
              {exportando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              {exportando ? 'Generando…' : 'Exportar Excel'}
            </button>
          ) : undefined
        }
      />

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm font-semibold text-slate-500 dark:text-slate-400">
          Cargando histórico…
        </div>
      ) : !hayHistorico ? (
        <EmptyState
          icon={Trophy}
          title="Todavía no hay datos cargados"
          subtitle="Falta correr la migración del histórico mensual en la base de datos."
        />
      ) : (
        <>
          <p className="text-[11px] font-semibold text-slate-450">
            Acumulado desde marzo 2026 según el seguimiento histórico — todo contado por guía: una guía con muchos ítems cuenta 1, y cada guía vale 1 punto.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 anim-stagger">
            <TurnoCard turno="A" stats={porTurno.A} estado={estado?.A} />
            <TurnoCard turno="B" stats={porTurno.B} estado={estado?.B} />
          </div>

          <div className="space-y-3">
            {/* Filtro de mes: "Todos" muestra la evolución completa; un
                mes puntual deja los tres paneles solo con ese mes, para
                leer sus números sin el ruido del resto. */}
            <div className="flex flex-wrap gap-1.5 border-t border-slate-200 dark:border-slate-800 pt-5">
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
        </>
      )}
    </div>
  );
}
