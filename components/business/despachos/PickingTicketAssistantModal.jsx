import React, { useRef, useState } from 'react';
import { Bot, FileUp, Loader2, Copy, Check, ArrowLeft } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

// mismo orden y nombres que las columnas del Excel de Salidas del usuario,
// para que "Copiar tabla" calce de una al pegar. "fecha"/"ticketNumber"/
// "frm"/"retiradoPor" son del ticket entero (from: 'header') y se repiten
// en cada fila; el resto es por Item Code (from: 'linea').
const COLUMNAS = [
  { key: 'fecha', label: 'FECHA DE ENTREGA', from: 'header' },
  { key: 'itemCode', label: 'ITEM CODE', from: 'linea' },
  { key: 'descripcion', label: 'DESCRIPCION', from: 'linea' },
  { key: 'cantidad', label: 'CANTIDAD DESPACHADA', from: 'linea' },
  { key: 'ticketNumber', label: 'PT NUMBER', from: 'header' },
  { key: 'frm', label: 'FRM', from: 'header' },
  { key: 'ubicacion', label: 'UBICACIÓN', from: 'linea' },
  { key: 'retiradoPor', label: 'RETIRADO POR', from: 'header' },
];

function val(field) {
  if (field && typeof field === 'object' && 'value' in field) return field.value ?? '';
  return field ?? '';
}

function normalize(data) {
  const header = data.header || {};
  const lineas = (data.lineas || []).map((linea) => ({
    itemCode: String(val(linea.itemCode) || '').toUpperCase(),
    descripcion: String(val(linea.descripcion) || ''),
    cantidad: val(linea.cantidad) ?? '',
    ubicacion: String(val(linea.ubicacion) || '').toUpperCase(),
  }));
  return {
    ticketNumber: String(val(header.ticketNumber) || ''),
    fecha: String(val(header.fecha) || ''),
    frm: String(val(header.frm) || ''),
    retiradoPor: String(val(header.retiradoPor) || ''),
    lineas,
    warnings: data.warnings || [],
  };
}

function celda(draft, linea, col) {
  return col.from === 'header' ? draft[col.key] : linea[col.key];
}

// sin fila de encabezados: se pega directo debajo de las columnas que ya
// existen en el Excel, no hace falta repetirlas
function buildTsv(draft) {
  const filas = [];
  for (const linea of draft.lineas) {
    filas.push(COLUMNAS.map((c) => String(celda(draft, linea, c) ?? '')).join('\t'));
  }
  return filas.join('\n');
}

function UploadStep({ file, setFile, onAnalyze, loading, error }) {
  const inputRef = useRef(null);
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border-2 border-blue-100 bg-blue-50 p-5 dark:border-blue-900/50 dark:bg-blue-950/20">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-600 text-white shadow-sm"><Bot size={22} /></div>
          <div>
            <h4 className="text-base font-extrabold text-slate-900 dark:text-white">Asistente de Picking Ticket</h4>
            <p className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">Escaneá o subí una foto del ticket. Te arma la tabla lista para copiar y pegar en el Excel — no guarda nada en la app.</p>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex min-h-[180px] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-blue-600 dark:hover:bg-blue-950/20"
      >
        <FileUp size={34} className="text-blue-600 dark:text-blue-300" />
        <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Tomar foto o elegir archivo</span>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">PDF, JPG, PNG o WEBP · máximo 15 MB</span>
        {file && <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-900/40 dark:text-blue-200">{file.name}</span>}
      </button>
      <input ref={inputRef} type="file" accept={ACCEPT} capture="environment" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/20 dark:text-rose-300">{error}</div>}

      <div className="flex justify-end gap-3">
        <Button type="button" variant="primary" icon={loading ? Loader2 : Bot} loading={loading} disabled={!file || loading} onClick={onAnalyze}>
          {loading ? 'Leyendo…' : 'Analizar ticket'}
        </Button>
      </div>
    </div>
  );
}

function ResultStep({ draft, onBack }) {
  const [copied, setCopied] = useState(false);

  async function copiarTabla() {
    try {
      await navigator.clipboard.writeText(buildTsv(draft));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard bloqueado (permiso o contexto no seguro) — no hay mucho más que hacer acá
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-4">
        <div><span className="text-slate-500 dark:text-slate-400">PT Number:</span> {draft.ticketNumber || '—'}</div>
        <div><span className="text-slate-500 dark:text-slate-400">Fecha:</span> {draft.fecha || '—'}</div>
        <div><span className="text-slate-500 dark:text-slate-400">FRM:</span> {draft.frm || '—'}</div>
        <div><span className="text-slate-500 dark:text-slate-400">Retirado por:</span> {draft.retiradoPor || '—'}</div>
      </div>

      {draft.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
          {draft.warnings.map((w, i) => <div key={i}>{w.message}</div>)}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 dark:bg-slate-800">
            <tr>
              {COLUMNAS.map((c) => (
                <th key={c.key} className="px-2 py-2 text-left font-bold text-slate-600 dark:text-slate-300">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {draft.lineas.length === 0 && (
              <tr><td colSpan={COLUMNAS.length} className="px-2 py-4 text-center font-semibold text-slate-400">No se detectaron líneas.</td></tr>
            )}
            {draft.lineas.map((linea, i) => (
              <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                {COLUMNAS.map((c) => (
                  <td key={c.key} className="px-2 py-1.5 font-semibold text-slate-700 dark:text-slate-200">{celda(draft, linea, c) || '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="secondary" icon={ArrowLeft} onClick={onBack}>Escanear otro</Button>
        <Button
          type="button"
          variant={copied ? 'confirm' : 'primary'}
          icon={copied ? Check : Copy}
          disabled={draft.lineas.length === 0}
          onClick={copiarTabla}
        >
          {copied ? 'Copiado — pegalo en el Excel' : 'Copiar tabla'}
        </Button>
      </div>
    </div>
  );
}

export default function PickingTicketAssistantModal({ open, onClose }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(null);

  async function analyze() {
    if (!file || loading) return;
    setLoading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/despachos/asistente/analizar-picking-ticket', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo analizar el ticket.');
      setDraft(normalize(data));
    } catch (err) {
      setError(err.message || 'No se pudo analizar el ticket.');
    } finally {
      setLoading(false);
    }
  }

  function resetUpload() {
    setDraft(null);
    setFile(null);
    setError('');
  }

  return (
    <Modal open={open} onClose={onClose} title="Asistente de Picking Ticket" subtitle="Escanea el ticket y copiá la tabla directo al Excel." size="xxl" isDirty={!!draft}>
      {draft ? (
        <ResultStep draft={draft} onBack={resetUpload} />
      ) : (
        <UploadStep file={file} setFile={setFile} onAnalyze={analyze} loading={loading} error={error} />
      )}
    </Modal>
  );
}
