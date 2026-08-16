import React, { useRef, useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Clock, Loader2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { parseRecepcionLoteXlsx } from '@/lib/excel/recepcionesExcel';
import { recepcionesService } from '@/lib/services/recepcionesService';

const ESTADO_ICONO = {
  pendiente: <Clock size={13} className="text-slate-400" />,
  procesando: <Loader2 size={13} className="animate-spin text-blue-500" />,
  ok: <CheckCircle2 size={13} className="text-emerald-500" />,
  error: <AlertTriangle size={13} className="text-rose-500" />,
};

// Importar VARIAS recepciones de una sola planilla — exclusivo de Soporte
// (ver MovimientoTipoView.jsx). "Importar Excel" normal solo cubre UNA
// guía por archivo, revisada a mano en NuevaRecepcionModal antes de
// guardar; acá el caso es cargar historial real por lote (ej. 180
// materiales de Leach Pad repartidos en 30 guías) sin repetir esa revisión
// 30 veces. No hay revisión línea por línea: cada guía se manda tal cual
// viene en el archivo a POST /api/recepciones (mismo RPC crear_recepcion
// de siempre, cero validación nueva), una por una y en orden — si una
// falla (ej. una guía con datos incompletos), las demás siguen procesando
// igual, y el resultado de cada una queda a la vista al final.
export default function ImportarRecepcionesLoteModal({ open, onClose, showToast, refreshData, today }) {
  const fileInputRef = useRef(null);
  const [grupos, setGrupos] = useState([]);
  const [fileName, setFileName] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [resultados, setResultados] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [done, setDone] = useState(false);

  const reset = () => {
    setGrupos([]);
    setFileName('');
    setResultados([]);
    setDone(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (processing) return;
    reset();
    onClose();
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoadingFile(true);
    try {
      const parsed = await parseRecepcionLoteXlsx(file);
      if (!parsed.length) {
        showToast?.('El archivo no tiene filas con datos, o ninguna fila tiene guía.', 'warning');
        return;
      }
      setFileName(file.name);
      setGrupos(parsed);
      setResultados(parsed.map(() => ({ status: 'pendiente' })));
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLoadingFile(false);
    }
  };

  const buildPayload = (grupo) => ({
    guia: grupo.header.guia,
    fecha: grupo.header.fecha || today,
    ordenCompra: '',
    proveedor: '',
    proyecto: '',
    recibidoPor: 'IMPORTACIÓN EN LOTE',
    observaciones: '',
    lineas: grupo.lineas.map((l) => ({
      descripcion: l.descripcion || '',
      proveedor: l.proveedor || '',
      tag: l.tag || '',
      itemCode: l.itemCode || '',
      // La base solo acepta cantidades enteras (columna tipo integer) —
      // una cantidad con decimales (ej. "7449,30") rechaza la recepción
      // entera con un error genérico, sin decir por qué. Se redondea acá
      // en vez de dejar que falle en silencio.
      cantidad: Math.round(Number(l.cantidad)),
      unidad: l.unidad || 'UN',
      ubicacion: l.ubicacion || '',
      custodia: l.custodia || '',
      tipoControl: 'cantidad',
      requierePreservacion: l.requierePreservacion ?? 'PENDIENTE',
      tipoResguardo: '',
      frecuencia: '',
      observaciones: l.observaciones || '',
      unidades: [],
    })),
  });

  const handleProcesar = async () => {
    setProcessing(true);
    setDone(false);
    const nuevos = grupos.map(() => ({ status: 'pendiente' }));
    setResultados(nuevos);
    // Secuencial a propósito, no en paralelo: cada recepción reserva su
    // propio código correlativo (REC-N) con un lock — mandarlas todas
    // juntas no las haría más rápido (el lock las serializa igual del
    // lado del servidor) y complicaría mostrar el progreso real.
    for (let i = 0; i < grupos.length; i += 1) {
      nuevos[i] = { status: 'procesando' };
      setResultados([...nuevos]);
      try {
        const payload = buildPayload(grupos[i]);
        const result = await recepcionesService.crear(payload, crypto.randomUUID());
        nuevos[i] = { status: 'ok', codigo: result.recepcion?.codigo };
      } catch (err) {
        nuevos[i] = { status: 'error', mensaje: err.message };
      }
      setResultados([...nuevos]);
    }
    setProcessing(false);
    setDone(true);
    const okCount = nuevos.filter((r) => r.status === 'ok').length;
    const errCount = nuevos.filter((r) => r.status === 'error').length;
    showToast?.(
      `Importación en lote: ${okCount} recepción(es) creada(s)${errCount ? `, ${errCount} con error` : ''}`,
      errCount ? 'warning' : 'success'
    );
    await refreshData?.();
  };

  const totalLineas = grupos.reduce((sum, g) => sum + g.lineas.length, 0);

  return (
    <Modal open={open} onClose={handleClose} wide isDirty={grupos.length > 0 && !done} title="Importar recepciones en lote" subtitle="Una sola planilla con varias guías — cada guía se crea como una recepción aparte, automáticamente.">
      <div className="space-y-4 font-sans">
        {!grupos.length && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-slate-250 dark:border-slate-750 bg-slate-50/50 dark:bg-slate-900/40 px-6 py-10 text-center">
            <FileSpreadsheet size={32} className="text-slate-400 dark:text-slate-600" />
            <div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Subí la planilla maestra</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Mismas columnas que "Importar Excel" (Descripción, Cantidad, etc.) más "Guía" (o "GD") en cada fila — las filas con la misma guía se agrupan solas en una recepción.
              </p>
            </div>
            <Button type="button" variant="primary" size="md" icon={Upload} loading={loadingFile} onClick={() => fileInputRef.current?.click()}>Elegir archivo</Button>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleFile} />
          </div>
        )}

        {grupos.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <FileSpreadsheet size={16} className="text-slate-400" /> {fileName} · {grupos.length} guía(s) · {totalLineas} línea(s)
              </div>
              {!processing && !done && (
                <Button type="button" variant="ghost" size="sm" onClick={reset}>Cambiar archivo</Button>
              )}
            </div>

            <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-left font-bold">Guía</th>
                    <th className="px-3 py-2 text-left font-bold">Fecha</th>
                    <th className="px-3 py-2 text-right font-bold">Líneas</th>
                    <th className="px-3 py-2 text-left font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850">
                  {grupos.map((g, idx) => {
                    const r = resultados[idx] || { status: 'pendiente' };
                    return (
                      <tr key={g.header.guia} className={r.status === 'error' ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''}>
                        <td className="px-3 py-2 font-mono text-blue-600 dark:text-blue-400">{g.header.guia}</td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{g.header.fecha || `${today} (hoy)`}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{g.lineas.length}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300" title={r.mensaje || ''}>
                            {ESTADO_ICONO[r.status]}
                            {r.status === 'ok' ? `Creada (${r.codigo})` : r.status === 'error' ? r.mensaje : r.status === 'procesando' ? 'Creando…' : 'Pendiente'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
        <Button type="button" variant="ghost" onClick={handleClose} disabled={processing}>{done ? 'Cerrar' : 'Cancelar'}</Button>
        {grupos.length > 0 && !done && (
          <Button type="button" variant="primary" icon={Upload} loading={processing} onClick={handleProcesar}>
            Procesar {grupos.length} recepci{grupos.length === 1 ? 'ón' : 'ones'}
          </Button>
        )}
      </div>
    </Modal>
  );
}
