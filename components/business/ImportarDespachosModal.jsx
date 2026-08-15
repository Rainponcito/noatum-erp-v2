import React, { useRef, useState } from 'react';
import { Upload, Download, FileSpreadsheet, CheckCircle2, AlertTriangle, XCircle, Trash2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { computeStockMap } from '@/lib/helpers';
import { parseDespachosXlsx, downloadDespachoPlantillaXlsx } from '@/lib/excel/despachosExcel';
import { movimientosService } from '@/lib/services/movimientosService';

// Importar Despachos desde Excel: sube un archivo, cada fila se resuelve
// contra el inventario (por Código Noatum) y se muestra acá para revisar
// ANTES de crear nada — nunca se descuenta stock a ciegas desde una
// planilla. Al confirmar, el servidor (app/api/movimientos/bulk-despacho)
// recorre cada fila con la misma validación que el formulario manual
// (stock, FMR, Picking Ticket según la configuración activa).
export default function ImportarDespachosModal({ open, onClose, items = [], movimientos = [], validaciones = [], showToast, refreshData }) {
  const fileInputRef = useRef(null);
  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isFmrRequired = validaciones?.find(r => r.id === 'fmr_required')?.activo === 1 && validaciones?.find(r => r.id === 'fmr_required')?.valor === 'true';
  const isPtRequired = validaciones?.find(r => r.id === 'picking_ticket_required')?.activo === 1 && validaciones?.find(r => r.id === 'picking_ticket_required')?.valor === 'true';
  const allowNegative = validaciones?.find(r => r.id === 'allow_negative_stock')?.activo === 1 && validaciones?.find(r => r.id === 'allow_negative_stock')?.valor === 'true';

  const reset = () => {
    setRows([]);
    setFileName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoadingFile(true);
    try {
      const parsed = await parseDespachosXlsx(file);
      if (!parsed.length) {
        showToast?.('El archivo no tiene filas con datos.', 'warning');
        return;
      }
      setFileName(file.name);
      setRows(parsed);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLoadingFile(false);
    }
  };

  // Resuelve cada fila contra el inventario cargado en pantalla, solo
  // para mostrarle al usuario qué va a pasar — la validación que de
  // verdad decide qué se crea corre en el servidor sobre datos frescos.
  const previewByStock = {};
  const stockMap = computeStockMap(movimientos);
  const preview = rows.map((row, idx) => {
    const codigo = (row.codigo || '').trim();
    const item = items.find((it) => (it.codigoNoatum || '').trim().toUpperCase() === codigo.toUpperCase());
    const cantidad = Number(row.cantidad);
    const problems = [];
    if (!codigo) problems.push('Falta el Código Noatum');
    else if (!item) problems.push('Código no encontrado en el inventario');
    if (!cantidad || isNaN(cantidad) || cantidad <= 0) problems.push('Cantidad inválida');
    if (!row.responsable) problems.push('Falta el responsable');
    if (isFmrRequired && !row.fmr) problems.push('Falta el FMR');
    if (isPtRequired && !row.pickingTicket) problems.push('Falta el Picking Ticket');

    if (item && cantidad > 0) {
      const yaUsado = previewByStock[item.id] || 0;
      const disponible = (stockMap.get(item.id)?.actual || 0) - yaUsado;
      if (!allowNegative && cantidad > disponible) {
        problems.push(`Stock insuficiente (disponible: ${disponible})`);
      } else {
        previewByStock[item.id] = yaUsado + cantidad;
      }
    }

    return { ...row, rowIndex: idx, item, cantidad, ok: problems.length === 0, problems };
  });

  const validCount = preview.filter((r) => r.ok).length;
  const invalidCount = preview.length - validCount;

  const removeRow = (rowIndex) => setRows((prev) => prev.filter((_, i) => i !== rowIndex));

  const handleConfirm = async () => {
    const validRows = preview.filter((r) => r.ok).map((r) => ({
      codigo: r.codigo, cantidad: r.cantidad, responsable: r.responsable,
      fmr: r.fmr, pickingTicket: r.pickingTicket, observaciones: r.observaciones,
    }));
    if (!validRows.length) return;
    setSubmitting(true);
    try {
      const result = await movimientosService.bulkCreateDespachos(validRows);
      const createdCount = result.created?.length || 0;
      const omittedCount = result.omitted?.length || 0;
      const errorCount = result.errors?.length || 0;
      let summary = `Importación completa: ${createdCount} despacho(s) creado(s)`;
      if (omittedCount) summary += `, ${omittedCount} omitido(s) por stock`;
      if (errorCount) summary += `, ${errorCount} con error`;
      showToast?.(summary, errorCount || omittedCount ? 'warning' : 'success');
      await refreshData?.();
      reset();
      onClose();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={handleClose} wide title="Importar Despachos desde Excel" subtitle="Subí una planilla y revisá cada fila antes de crear los despachos.">
      <div className="space-y-4 font-sans">
        {!rows.length && (
          <>
            <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-slate-250 dark:border-slate-750 bg-slate-50/50 dark:bg-slate-900/40 px-6 py-10 text-center">
              <FileSpreadsheet size={32} className="text-slate-400 dark:text-slate-600" />
              <div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Subí tu planilla de despachos</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Columnas: Código Noatum, Cantidad, Responsable, FMR, Picking Ticket, Observaciones.</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button type="button" variant="primary" size="md" icon={Upload} loading={loadingFile} onClick={() => fileInputRef.current?.click()}>Elegir archivo</Button>
                <Button type="button" variant="secondary" size="md" icon={Download} onClick={downloadDespachoPlantillaXlsx}>Descargar plantilla</Button>
              </div>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleFile} />
            </div>
          </>
        )}

        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <FileSpreadsheet size={16} className="text-slate-400" /> {fileName} · {preview.length} fila(s)
              </div>
              <div className="flex items-center gap-3 text-xs font-bold">
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"><CheckCircle2 size={14} /> {validCount} listas</span>
                {invalidCount > 0 && <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400"><XCircle size={14} /> {invalidCount} con error</span>}
                <Button type="button" variant="ghost" size="sm" onClick={reset}>Cambiar archivo</Button>
              </div>
            </div>

            <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-left font-bold">Código</th>
                    <th className="px-3 py-2 text-left font-bold">Material</th>
                    <th className="px-3 py-2 text-right font-bold">Cant.</th>
                    <th className="px-3 py-2 text-left font-bold">Responsable</th>
                    <th className="px-3 py-2 text-left font-bold">Estado</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850">
                  {preview.map((row) => (
                    <tr key={row.rowIndex} className={row.ok ? '' : 'bg-rose-50/50 dark:bg-rose-950/20'}>
                      <td className="px-3 py-2 font-mono text-blue-600 dark:text-blue-400">{row.codigo || '—'}</td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{row.item?.descripcion || '—'}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{row.cantidad || '—'}</td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{row.responsable || '—'}</td>
                      <td className="px-3 py-2">
                        {row.ok
                          ? <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold"><CheckCircle2 size={13} /> Lista</span>
                          : <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold" title={row.problems.join(' · ')}><AlertTriangle size={13} /> {row.problems[0]}</span>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" onClick={() => removeRow(row.rowIndex)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-600" aria-label="Quitar fila">
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {invalidCount > 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-400">Las filas con error no se van a importar — corregilas en el archivo y volvé a subirlo, o quitalas de la lista.</p>
            )}
          </>
        )}
      </div>

      <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
        <Button type="button" variant="ghost" onClick={handleClose} disabled={submitting}>Cancelar</Button>
        {rows.length > 0 && (
          <Button type="button" variant="primary" icon={Upload} loading={submitting} disabled={!validCount} onClick={handleConfirm}>
            Importar {validCount} despacho{validCount === 1 ? '' : 's'}
          </Button>
        )}
      </div>
    </Modal>
  );
}
