import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Tv, Truck, PackagePlus, PackageMinus, ClipboardCheck, ClipboardList, Maximize, Minimize,
  X, CircleDot, AlertTriangle, ArrowDownToLine, ArrowUpFromLine,
} from 'lucide-react';
import { actividadService } from '@/lib/services/actividadService';
import { guiasDespachoService } from '@/lib/services/guiasDespachoService';
import { nowChile } from '@/lib/helpers';

const TURNOS = {
  A: { label: 'Turno A', color: '#f59e0b', bg: 'bg-amber-500/15', text: 'text-amber-400', border: 'border-amber-500/30' },
  B: { label: 'Turno B', color: '#6366f1', bg: 'bg-indigo-500/15', text: 'text-indigo-400', border: 'border-indigo-500/30' },
};

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function fechaLarga(fechaISO) {
  const d = new Date(`${fechaISO}T12:00:00`);
  return `${DIAS_SEMANA[d.getDay()]} ${d.getDate()} de ${MESES_CORTOS[d.getMonth()]}`.replace(/^\w/, (c) => c.toUpperCase());
}

function estadoTurnoTexto(estado) {
  if (!estado) return '—';
  return estado.enTurno ? `En turno · día ${estado.dia} de ${estado.deDias}` : `Descansando · vuelve en ${estado.diasParaVolver} días`;
}

// Tarjeta de KPI grande, pensada para leerse desde varios metros de
// distancia — número enorme, etiqueta chica arriba, sin adornos que
// compitan por atención (esto se mira de reojo al pasar, no se opera).
function KpiTile({ icon: Icon, label, value, accent = 'text-white' }) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex items-center gap-2 text-slate-400">
        <Icon size={16} strokeWidth={2.25} />
        <span className="text-[11px] font-bold uppercase tracking-[0.12em]">{label}</span>
      </div>
      <p className={`mt-3 font-mono text-5xl font-extrabold tabular-nums leading-none ${accent}`}>{value}</p>
    </div>
  );
}

function TurnoBar({ turno, valor, max }) {
  const t = TURNOS[turno];
  const pct = max > 0 ? Math.max(4, Math.round((valor / max) * 100)) : 4;
  return (
    <div className="flex items-center gap-4">
      <span className={`w-20 shrink-0 text-sm font-extrabold uppercase tracking-wide ${t.text}`}>{t.label}</span>
      <div className="h-8 flex-1 overflow-hidden rounded-lg bg-white/5">
        <div
          className="h-full rounded-lg transition-[width] duration-700 ease-out"
          style={{ width: `${pct}%`, backgroundColor: t.color }}
        />
      </div>
      <span className="w-16 shrink-0 text-right font-mono text-2xl font-extrabold tabular-nums text-white">{valor}</span>
    </div>
  );
}

const TIPO_ICONO = { Entrada: ArrowDownToLine, Salida: ArrowUpFromLine };

// Torre de Control — pantalla de solo lectura pensada para quedar
// colgada en un monitor de la bodega (ver AppShell.jsx: esta vista
// renderiza sin Sidebar/Header/BottomNav, a pantalla completa). No
// inventa ningún dato nuevo: reusa exactamente lo mismo que ya calculan
// Avance por Turno (actividadService.getRanking), Guías a chequear y el
// Dashboard (statuses/movimientos, pasados como prop desde AppContent),
// solo que juntos y en letra grande. Se actualiza sola cada 20-30s —
// nadie tiene que tocarla.
export default function TorreControlView({ statuses = [], movimientos = [], onExit }) {
  const [ranking, setRanking] = useState(null);
  const [guias, setGuias] = useState(null);
  const [ahora, setAhora] = useState(() => nowChile());
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  // Reloj en vivo — el único motivo de esta pantalla es poder mirarla de
  // lejos sin tocar nada, así que la hora tiene que andar sola.
  useEffect(() => {
    const id = setInterval(() => setAhora(nowChile()), 1000);
    return () => clearInterval(id);
  }, []);

  const cargarRanking = async () => {
    try {
      const res = await actividadService.getRanking('dia');
      if (mountedRef.current) setRanking(res);
    } catch {
      // Best-effort: si falla, esta sección simplemente no actualiza —
      // una pantalla colgada en la pared nunca debe mostrar un error.
    }
  };
  const cargarGuias = async () => {
    try {
      const res = await guiasDespachoService.listar();
      if (mountedRef.current) setGuias(Array.isArray(res) ? res : []);
    } catch {}
  };

  useEffect(() => {
    cargarRanking();
    cargarGuias();
    const idRanking = setInterval(cargarRanking, 20_000);
    const idGuias = setInterval(cargarGuias, 30_000);
    return () => { clearInterval(idRanking); clearInterval(idGuias); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pantalla completa real (API del navegador): oculta también la barra
  // del navegador, no solo el chrome de la app — para dejar la pantalla
  // 100% limpia en el monitor colgado en la bodega.
  useEffect(() => {
    const onChange = () => setPantallaCompleta(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const togglePantallaCompleta = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  // Evita que el monitor se apague solo estando colgado en la bodega —
  // best-effort: si el navegador no soporta Wake Lock, simplemente no
  // hace nada, nunca rompe el resto de la pantalla.
  useEffect(() => {
    let lock = null;
    const pedir = async () => {
      try { lock = await navigator.wakeLock?.request?.('screen'); } catch {}
    };
    pedir();
    const onVisibility = () => { if (document.visibilityState === 'visible') pedir(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      lock?.release?.().catch(() => {});
    };
  }, []);

  const porTurno = ranking?.porTurno;
  const totalHoy = (letra, campo) => porTurno?.[letra]?.[campo] || 0;
  const recepcionesHoy = totalHoy('A', 'recepciones') + totalHoy('B', 'recepciones');
  const despachosHoy = totalHoy('A', 'despachos') + totalHoy('B', 'despachos');
  const chequeosHoy = totalHoy('A', 'chequeos') + totalHoy('B', 'chequeos');
  const camionesHoy = totalHoy('A', 'cargaCamion') + totalHoy('A', 'descargaCamion') + totalHoy('B', 'cargaCamion') + totalHoy('B', 'descargaCamion');
  const puntosA = porTurno?.A?.puntos || 0;
  const puntosB = porTurno?.B?.puntos || 0;
  const maxPuntos = Math.max(puntosA, puntosB, 1);

  const guiasPendientes = useMemo(
    () => (guias || []).filter((g) => g.estado === 'PENDIENTE' || g.estado === 'EN_PROCESO').length,
    [guias]
  );

  const vencidos = useMemo(() => statuses.filter((s) => s.estado === 'Atrasado'), [statuses]);
  const alertas = useMemo(
    () => [...vencidos].sort((a, b) => (a.dias ?? 0) - (b.dias ?? 0)).slice(0, 6),
    [vencidos]
  );

  const itemsById = useMemo(() => new Map(statuses.map((s) => [s.item?.id, s.item])), [statuses]);
  const actividadReciente = useMemo(
    () => movimientos
      .filter((m) => m.fecha === ahora.fecha)
      .sort((a, b) => `${b.fecha} ${b.hora || ''}`.localeCompare(`${a.fecha} ${a.hora || ''}`))
      .slice(0, 8),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [movimientos, ahora.fecha]
  );

  return (
    <div className="min-h-screen w-full bg-slate-950 px-6 py-5 font-sans text-white sm:px-10 sm:py-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-center gap-3.5">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-blue-500/15 text-blue-400">
            <Tv size={24} strokeWidth={2.25} />
          </div>
          <div>
            <p className="flex items-center gap-2 text-xl font-extrabold uppercase tracking-wide">
              Torre de Control
              <span className="flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                <CircleDot size={9} className="animate-pulse" /> En vivo
              </span>
            </p>
            <p className="text-sm font-semibold text-slate-400">{fechaLarga(ahora.fecha)}</p>
          </div>
        </div>

        <div className="flex items-center gap-5">
          <p className="font-mono text-4xl font-extrabold tabular-nums sm:text-5xl">{ahora.hora.slice(0, 5)}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePantallaCompleta}
              title={pantallaCompleta ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              {pantallaCompleta ? <Minimize size={17} /> : <Maximize size={17} />}
            </button>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                title="Salir de Torre de Control"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X size={17} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Estado de cada cuadrilla */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {['A', 'B'].map((letra) => {
          const t = TURNOS[letra];
          const estado = ranking?.estado?.[letra];
          return (
            <div key={letra} className={`flex items-center gap-3.5 rounded-2xl border ${t.border} ${t.bg} px-4 py-3`}>
              <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${t.border} font-mono text-lg font-extrabold ${t.text}`}>
                {letra}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold">{t.label}</p>
                <p className={`flex items-center gap-1.5 text-xs font-bold ${estado?.enTurno ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {estado?.enTurno && <CircleDot size={9} className="animate-pulse" />}
                  {estadoTurnoTexto(estado)}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* KPIs del día */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiTile icon={PackagePlus} label="Recepciones hoy" value={recepcionesHoy} accent="text-emerald-400" />
        <KpiTile icon={PackageMinus} label="Despachos hoy" value={despachosHoy} accent="text-blue-400" />
        <KpiTile icon={ClipboardCheck} label="Chequeos hoy" value={chequeosHoy} accent="text-cyan-400" />
        <KpiTile icon={Truck} label="Camiones hoy" value={camionesHoy} accent="text-amber-400" />
        <KpiTile icon={ClipboardList} label="Guías pendientes" value={guiasPendientes} accent={guiasPendientes > 0 ? 'text-amber-400' : 'text-white'} />
        <KpiTile icon={AlertTriangle} label="Preservación vencida" value={vencidos.length} accent={vencidos.length > 0 ? 'text-rose-400' : 'text-white'} />
      </div>

      {/* Comparación de turnos + alertas/actividad */}
      <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <p className="mb-4 text-xs font-extrabold uppercase tracking-wider text-slate-400">Avance por turno · hoy</p>
          <div className="space-y-4">
            <TurnoBar turno="A" valor={puntosA} max={maxPuntos} />
            <TurnoBar turno="B" valor={puntosB} max={maxPuntos} />
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <p className="mb-3 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-400">
            <AlertTriangle size={13} /> Preservación por vencer
          </p>
          {alertas.length === 0 ? (
            <p className="py-6 text-center text-sm font-semibold text-slate-500">Nada urgente por ahora.</p>
          ) : (
            <div className="space-y-2">
              {alertas.map((s) => (
                <div key={s.item?.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2">
                  <span className="truncate text-sm font-bold text-slate-200">{s.item?.descripcion || 'Material'}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${s.estado === 'Atrasado' ? 'bg-rose-500/15 text-rose-400' : 'bg-amber-500/15 text-amber-400'}`}>
                    {s.estado === 'Atrasado' ? `Vencido hace ${Math.abs(s.dias ?? 0)}d` : `Vence en ${s.dias ?? 0}d`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Actividad reciente */}
      <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-400">Actividad reciente de hoy</p>
        {actividadReciente.length === 0 ? (
          <p className="py-6 text-center text-sm font-semibold text-slate-500">Todavía no hay movimientos registrados hoy.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {actividadReciente.map((m, i) => {
              const Icon = TIPO_ICONO[m.tipo] || ClipboardList;
              const item = itemsById.get(m.itemId);
              return (
                <div key={`${m.id || i}`} className="flex items-center gap-3 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${m.tipo === 'Entrada' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}`}>
                    <Icon size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-200">{item?.descripcion || m.detalle || 'Movimiento'}</p>
                    <p className="truncate text-[11px] font-semibold text-slate-450">{m.usuario || '—'} · {(m.hora || '').slice(0, 5)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <p className="mt-4 text-center text-[11px] font-semibold text-slate-600">
        Se actualiza sola cada 20-30 segundos · última hora local {ahora.hora.slice(0, 5)}
      </p>
    </div>
  );
}
