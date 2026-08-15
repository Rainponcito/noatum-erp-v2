import React, { useState, useRef } from 'react';
import { Upload, Loader2, ShieldAlert, CheckCircle2, XCircle, AlertTriangle, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { parseBodegaLegadaXlsx, agruparEntradasPorProtocolo, simularMigracion } from '@/lib/excel/bodegaMigracion';

const LOTE_GRUPOS_ENTRADA = 10;
const LOTE_FILAS_SALIDA = 100;

function StatCard({ label, value, tone = 'neutral' }) {
  const toneClass = {
    neutral: 'text-slate-900 dark:text-white',
    good: 'text-emerald-600 dark:text-emerald-400',
    warn: 'text-amber-600 dark:text-amber-400',
    bad: 'text-red-600 dark:text-red-400',
  }[tone];
  return (
    <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3.5">
      <p className={`text-2xl font-black leading-none ${toneClass}`}>{value}</p>
      <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  );
}

function CollapsibleList({ title, items, renderItem, tone }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return (
    <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold cursor-pointer ${tone === 'bad' ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`}
      >
        <span>{title} ({items.length})</span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {open && (
        <div className="max-h-[280px] overflow-y-auto scrollbar-thin border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {items.slice(0, 300).map((item, idx) => (
            <div key={idx} className="px-3.5 py-2 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              {renderItem(item)}
            </div>
          ))}
          {items.length > 300 && (
            <div className="px-3.5 py-2 text-[11px] font-semibold text-slate-400">…y {items.length - 300} más.</div>
          )}
        </div>
      )}
    </div>
  );
}

export default function MigracionBodegaModal({ open, onClose, showToast }) {
  const fileInputRef = useRef(null);
  const [parsing, setParsing] = useState(false);
  const [datos, setDatos] = useState(null); // { entradas, salidas, controlStock }
  const [simulacion, setSimulacion] = useState(null);
  const [error, setError] = useState('');

  const [migrando, setMigrando] = useState(false);
  const [progreso, setProgreso] = useState(null); // { fase, hechos, total }
  const [reporte, setReporte] = useState(null); // resumen final

  // Deshacer TODO lo que la migración creó hasta ahora (de cualquier
  // proyecto), para volver a correrla de cero ahora que filtra solo
  // Leach Pad — ver app/api/migracion/bodega/borrar-todo/route.js.
  const [limpiando, setLimpiando] = useState(false);
  const [limpieza, setLimpieza] = useState(null); // resumen del dry-run
  const [confirmLimpiezaOpen, setConfirmLimpiezaOpen] = useState(false);

  const handleRevisarLimpieza = async () => {
    setLimpiando(true);
    setLimpieza(null);
    try {
      const res = await fetch('/api/migracion/bodega/borrar-todo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo revisar qué se borraría');
      setLimpieza(data.resumen);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLimpiando(false);
    }
  };

  const handleConfirmarLimpieza = async () => {
    setConfirmLimpiezaOpen(false);
    setLimpiando(true);
    try {
      const res = await fetch('/api/migracion/bodega/borrar-todo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: false }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo completar el borrado');
      setLimpieza(null);
      setDatos(null);
      setSimulacion(null);
      setReporte(null);
      showToast?.(
        `Borrado completo: ${data.resumen.recepciones} recepción(es), ${data.resumen.materialesEntrada + data.resumen.materialesPlaceholder} material(es) y ${data.resumen.movimientos} movimiento(s) eliminados. Ya podés migrar de nuevo desde 0.`,
        'success'
      );
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLimpiando(false);
    }
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setParsing(true);
    setError('');
    setDatos(null);
    setSimulacion(null);
    setReporte(null);
    try {
      const parsed = await parseBodegaLegadaXlsx(file);
      if (!parsed.diagnostico.entradaHeaderEncontrado && !parsed.diagnostico.salidaHeaderEncontrado) {
        throw new Error('No se reconoció ninguna hoja de Entrada ni Salida en este archivo — revisá que tenga esas pestañas.');
      }
      setDatos(parsed);
      setSimulacion(simularMigracion(parsed));
    } catch (err) {
      setError(err.message);
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmar = async () => {
    if (!datos) return;
    setMigrando(true);
    const grupos = agruparEntradasPorProtocolo(datos.entradas);
    const resultadosEntrada = [];
    setProgreso({ fase: 'Recepciones', hechos: 0, total: grupos.length });
    for (let i = 0; i < grupos.length; i += LOTE_GRUPOS_ENTRADA) {
      const lote = grupos.slice(i, i + LOTE_GRUPOS_ENTRADA);
      try {
        const res = await fetch('/api/migracion/bodega/entrada', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ grupos: lote }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al procesar el lote de recepciones');
        resultadosEntrada.push(...(data.resultados || []));
      } catch (err) {
        setMigrando(false);
        setProgreso(null);
        showToast?.(`Se detuvo en el lote de recepciones ${i / LOTE_GRUPOS_ENTRADA + 1}: ${err.message}`, 'error');
        return;
      }
      setProgreso({ fase: 'Recepciones', hechos: Math.min(i + LOTE_GRUPOS_ENTRADA, grupos.length), total: grupos.length });
    }

    const salidasValidas = datos.salidas; // el endpoint decide fila por fila si hay stock migrado suficiente
    const resultadosSalida = [];
    setProgreso({ fase: 'Despachos', hechos: 0, total: salidasValidas.length });
    for (let i = 0; i < salidasValidas.length; i += LOTE_FILAS_SALIDA) {
      const lote = salidasValidas.slice(i, i + LOTE_FILAS_SALIDA);
      try {
        const res = await fetch('/api/migracion/bodega/salida', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filas: lote }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al procesar el lote de despachos');
        resultadosSalida.push(...(data.resultados || []));
      } catch (err) {
        setMigrando(false);
        setProgreso(null);
        showToast?.(`Recepciones migradas OK. Se detuvo en el lote de despachos ${i / LOTE_FILAS_SALIDA + 1}: ${err.message}`, 'error');
        setReporte({
          entradaOk: resultadosEntrada.filter((r) => r.ok).length,
          entradaError: resultadosEntrada.filter((r) => !r.ok).length,
          salidaOk: resultadosSalida.filter((r) => r.ok).length,
          salidaError: resultadosSalida.filter((r) => !r.ok).length,
          salidaErrores: resultadosSalida.filter((r) => !r.ok),
          incompleto: true,
        });
        return;
      }
      setProgreso({ fase: 'Despachos', hechos: Math.min(i + LOTE_FILAS_SALIDA, salidasValidas.length), total: salidasValidas.length });
    }

    setMigrando(false);
    setProgreso(null);
    setReporte({
      entradaOk: resultadosEntrada.filter((r) => r.ok).length,
      entradaIdempotente: resultadosEntrada.filter((r) => r.ok && r.idempotent).length,
      entradaError: resultadosEntrada.filter((r) => !r.ok).length,
      entradaErrores: resultadosEntrada.filter((r) => !r.ok),
      salidaOk: resultadosSalida.filter((r) => r.ok).length,
      salidaYaMigrada: resultadosSalida.filter((r) => r.ok && r.yaMigrada).length,
      salidaError: resultadosSalida.filter((r) => !r.ok).length,
      salidaErrores: resultadosSalida.filter((r) => !r.ok),
      incompleto: false,
    });
    showToast?.('Migración completa — revisá el reporte final.', 'success');
  };

  // Backfill de comentarios para recepciones que YA existen (creadas
  // antes de que el comentario por línea se incluyera en el payload) —
  // no crea nada nuevo, solo actualiza recepcion_lineas.observaciones
  // matcheando por contenido dentro de la misma recepción (ver
  // app/api/migracion/bodega/comentarios/route.js). Mismo archivo,
  // mismo agrupamiento por protocolo de siempre.
  const handleAgregarComentarios = async () => {
    if (!datos) return;
    setMigrando(true);
    const grupos = agruparEntradasPorProtocolo(datos.entradas);
    const resultados = [];
    setProgreso({ fase: 'Comentarios', hechos: 0, total: grupos.length });
    for (let i = 0; i < grupos.length; i += LOTE_GRUPOS_ENTRADA) {
      const lote = grupos.slice(i, i + LOTE_GRUPOS_ENTRADA);
      try {
        const res = await fetch('/api/migracion/bodega/comentarios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ grupos: lote }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al procesar el lote de comentarios');
        resultados.push(...(data.resultados || []));
      } catch (err) {
        setMigrando(false);
        setProgreso(null);
        showToast?.(`Se detuvo en el lote de comentarios ${i / LOTE_GRUPOS_ENTRADA + 1}: ${err.message}`, 'error');
        return;
      }
      setProgreso({ fase: 'Comentarios', hechos: Math.min(i + LOTE_GRUPOS_ENTRADA, grupos.length), total: grupos.length });
    }
    setMigrando(false);
    setProgreso(null);
    const actualizadas = resultados.reduce((sum, r) => sum + (r.actualizadas || 0), 0);
    const noEncontradas = resultados.filter((r) => !r.ok).length;
    setReporte({
      soloComentarios: true,
      comentariosActualizados: actualizadas,
      comentariosRecepcionesNoEncontradas: noEncontradas,
      comentariosErrores: resultados.filter((r) => !r.ok),
      incompleto: false,
    });
    showToast?.(`Comentarios actualizados en ${actualizadas} línea(s).`, 'success');
  };

  return (
    <Modal
      open={open}
      onClose={migrando ? () => {} : onClose}
      title="Migración de bodega desde Excel"
      subtitle="Reconstruye el historial real de recepciones y despachos a partir de una planilla legada (hojas Entrada/Salida/ControlStock)."
    >
      <div className="space-y-4 font-sans">
        {!migrando && !reporte && (
          <div className="rounded-xl border-2 border-rose-500/30 bg-rose-500/5 p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-rose-700 dark:text-rose-400">
              Empezar de 0: borra TODO lo que esta migración haya creado hasta ahora (de cualquier proyecto), para volver a cargar solo Leach Pad desde cero.
            </p>
            <p className="text-[11px] font-semibold text-rose-600/80 dark:text-rose-400/70">
              Nunca toca recepciones/despachos/materiales cargados a mano por un operador — solo lo que dejó esta herramienta.
            </p>
            {!limpieza ? (
              <Button variant="secondary" size="sm" icon={limpiando ? Loader2 : Trash2} disabled={limpiando} onClick={handleRevisarLimpieza} className="border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400">
                {limpiando ? 'Revisando…' : 'Revisar qué se borraría'}
              </Button>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <StatCard label="Recepciones" value={limpieza.recepciones} tone="bad" />
                  <StatCard label="Líneas" value={limpieza.lineas} tone="bad" />
                  <StatCard label="Materiales (entrada)" value={limpieza.materialesEntrada} tone="bad" />
                  <StatCard label="Materiales placeholder" value={limpieza.materialesPlaceholder} tone="bad" />
                  <StatCard label="Movimientos" value={limpieza.movimientos} tone="bad" />
                  {limpieza.materialesBloqueadosPorPreservacion > 0 && (
                    <StatCard label="Bloqueados (tienen preservación)" value={limpieza.materialesBloqueadosPorPreservacion} tone="warn" />
                  )}
                </div>
                {limpieza.itemsAjenosTocadosPorDespachoMigrado > 0 && (
                  <p className="flex items-start gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    {limpieza.itemsAjenosTocadosPorDespachoMigrado} material(es) que NO son de esta migración recibieron un despacho migrado (mismo Item Code que un lote migrado) — el despacho se borra, esos materiales no se tocan.
                  </p>
                )}
                <div className="flex items-center justify-end gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setLimpieza(null)} disabled={limpiando}>Cancelar</Button>
                  <Button variant="danger" size="sm" icon={limpiando ? Loader2 : Trash2} disabled={limpiando} onClick={() => setConfirmLimpiezaOpen(true)}>
                    {limpiando ? 'Borrando…' : 'Confirmar borrado'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {!datos && (
          <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.xlsm" className="hidden" onChange={handleFile} />
            <Button onClick={() => fileInputRef.current?.click()} disabled={parsing} className="mx-auto">
              {parsing ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              <span className="ml-1.5">{parsing ? 'Leyendo archivo…' : 'Elegir archivo .xlsx / .xlsm'}</span>
            </Button>
            {error && (
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs font-bold text-red-600 dark:text-red-400">
                <ShieldAlert size={14} /> {error}
              </p>
            )}
          </div>
        )}

        {datos && simulacion && !migrando && !reporte && (
          <>
            <div className="rounded-xl border-2 border-blue-500/30 bg-blue-500/5 p-3 text-xs font-semibold text-blue-700 dark:text-blue-400">
              Esto es una <strong>simulación</strong> — nada se guardó todavía. Los despachos sin stock migrado suficiente igual se crean y quedan en negativo (visible en Materiales), no se descartan.
            </div>
            <div className="rounded-xl border-2 border-amber-500/30 bg-amber-500/5 p-3 text-xs font-semibold text-amber-700 dark:text-amber-400">
              Filtrado a <strong>solo Leach Pad</strong>: el archivo tiene {datos.diagnostico.entradaLineasTotalesEnArchivo} líneas de entrada y {datos.diagnostico.salidaLineasTotalesEnArchivo} de salida en total — de esas, se van a migrar {simulacion.totalLineasEntrada} de entrada y {simulacion.totalDespachos} de salida por tener &quot;LEACHPAD&quot; en el comentario (o compartir Item Code con una que sí lo tiene). El resto (otros proyectos) no se toca.
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <StatCard label="Recepciones a crear" value={simulacion.totalRecepciones} />
              <StatCard label="Líneas de entrada" value={simulacion.totalLineasEntrada} />
              <StatCard label="Materiales únicos" value={simulacion.itemCodesUnicos} />
              <StatCard label="Despachos totales" value={simulacion.totalDespachos} />
              <StatCard label="Con descuadre (quedan en negativo)" value={simulacion.totalDespachosConDescuadre} tone={simulacion.totalDespachosConDescuadre ? 'warn' : 'good'} />
              <StatCard label="Ítems placeholder a crear" value={simulacion.totalPlaceholdersNecesarios} tone={simulacion.totalPlaceholdersNecesarios ? 'warn' : 'good'} />
              <StatCard label="No calzan c/ ControlStock" value={simulacion.totalMismatches} tone={simulacion.totalMismatches ? 'warn' : 'good'} />
            </div>

            <CollapsibleList
              title="Despachos que van a dejar stock negativo (sin suficiente entrada migrada)"
              items={simulacion.despachosConDescuadre}
              tone="warn"
              renderItem={(d) => `${d.fecha} · ${d.itemCode || '(sin código)'} · ${d.descripcion || ''} · pidió ${d.cantidadSolicitada}, cubre ${d.cantidadCubierta} (${d.faltante} quedan en negativo)`}
            />
            <CollapsibleList
              title="Materiales cuyo stock proyectado no calza con ControlStock"
              items={simulacion.mismatches}
              tone="warn"
              renderItem={(m) => `${m.itemCode} · proyectado ${m.stockProyectado} vs. declarado ${m.stockDeclarado}`}
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => { setDatos(null); setSimulacion(null); }}>Elegir otro archivo</Button>
              <Button variant="secondary" onClick={handleAgregarComentarios} title="Solo actualiza el comentario de recepciones que ya existen — no crea nada nuevo.">
                Agregar comentarios a lo ya migrado
              </Button>
              <Button onClick={handleConfirmar} className="bg-emerald-600 hover:bg-emerald-700">
                Confirmar migración real
              </Button>
            </div>
          </>
        )}

        {migrando && progreso && (
          <div className="space-y-3 py-6 text-center">
            <Loader2 size={28} className="mx-auto animate-spin text-blue-500" />
            <p className="text-sm font-bold text-slate-900 dark:text-white">Migrando {progreso.fase.toLowerCase()}…</p>
            <div className="mx-auto h-2 w-full max-w-sm overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full bg-blue-500 transition-all" style={{ width: `${(progreso.hechos / Math.max(1, progreso.total)) * 100}%` }} />
            </div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{progreso.hechos} / {progreso.total} — no cierres esta ventana.</p>
          </div>
        )}

        {reporte && reporte.soloComentarios && (
          <div className="space-y-3">
            <div className="rounded-xl border-2 border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 size={14} className="inline mr-1.5" /> Comentarios actualizados.
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <StatCard label="Líneas con comentario agregado" value={reporte.comentariosActualizados} tone="good" />
              <StatCard label="Recepciones no encontradas" value={reporte.comentariosRecepcionesNoEncontradas} tone={reporte.comentariosRecepcionesNoEncontradas ? 'warn' : 'good'} />
            </div>
            {!!reporte.comentariosErrores?.length && (
              <CollapsibleList title="Sin actualizar" items={reporte.comentariosErrores} tone="warn" renderItem={(r) => `${r.clientRequestId}: ${r.motivo}`} />
            )}
            <div className="flex justify-end pt-2">
              <Button variant="secondary" onClick={onClose}>Cerrar</Button>
            </div>
          </div>
        )}

        {reporte && !reporte.soloComentarios && (
          <div className="space-y-3">
            <div className={`rounded-xl border-2 p-3 text-xs font-bold ${reporte.incompleto ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'}`}>
              {reporte.incompleto ? <AlertTriangle size={14} className="inline mr-1.5" /> : <CheckCircle2 size={14} className="inline mr-1.5" />}
              {reporte.incompleto ? 'Migración incompleta — se cortó a mitad de camino.' : 'Migración terminada.'}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <StatCard label="Recepciones creadas" value={reporte.entradaOk} tone="good" />
              <StatCard label="...ya existían de antes" value={reporte.entradaIdempotente} />
              <StatCard label="Recepciones con error" value={reporte.entradaError} tone={reporte.entradaError ? 'bad' : 'good'} />
              <StatCard label="Despachos creados/OK" value={reporte.salidaOk} tone="good" />
              <StatCard label="...ya migrados de antes" value={reporte.salidaYaMigrada} />
              <StatCard label="Despachos con error" value={reporte.salidaError} tone={reporte.salidaError ? 'bad' : 'good'} />
            </div>
            {!!reporte.entradaErrores?.length && (
              <CollapsibleList title="Errores en recepciones" items={reporte.entradaErrores} tone="bad" renderItem={(r) => `${r.clientRequestId}: ${r.error}`} />
            )}
            {!!reporte.salidaErrores?.length && (
              <CollapsibleList title="Errores en despachos" items={reporte.salidaErrores} tone="bad" renderItem={(r) => `${r.fila?.fecha} · ${r.fila?.itemCode}: ${r.error}`} />
            )}
            <div className="flex justify-end pt-2">
              <Button variant="secondary" onClick={onClose}>Cerrar</Button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmLimpiezaOpen}
        tone="danger"
        title="Borrar todo lo migrado hasta ahora"
        description={`Se van a eliminar ${limpieza?.recepciones ?? 0} recepción(es), ${(limpieza?.materialesEntrada ?? 0) + (limpieza?.materialesPlaceholder ?? 0)} material(es) y ${limpieza?.movimientos ?? 0} movimiento(s) creados por esta migración. Esta acción no se puede deshacer. Los datos cargados a mano por operadores no se tocan.`}
        confirmLabel="Sí, borrar todo"
        loadingLabel="Borrando…"
        loading={limpiando}
        onConfirm={handleConfirmarLimpieza}
        onCancel={() => setConfirmLimpiezaOpen(false)}
      />
    </Modal>
  );
}
