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

// varias fotos/páginas del mismo (o distintos) ticket: junta todas las
// líneas en una sola tabla. El header lo toma del primer archivo que traiga
// cada dato — si la página 1 no tiene "frm" pero la página 2 sí, lo completa.
function mergeDrafts(drafts) {
  const merged = { ticketNumber: '', fecha: '', frm: '', retiradoPor: '', lineas: [], warnings: [] };
  for (const d of drafts) {
    merged.ticketNumber ||= d.ticketNumber;
    merged.fecha ||= d.fecha;
    merged.frm ||= d.frm;
    merged.retiradoPor ||= d.retiradoPor;
    merged.lineas.push(...d.lineas);
    merged.warnings.push(...d.warnings);
  }
  return merged;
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

function UploadStep({ files, setFiles, onAnalyze, loading, error, progress }) {
  const inputRef = useRef(null);

  function addFiles(newFiles) {
    setFiles((prev) => [...prev, ...Array.from(newFiles)]);
  }

  function quitarArchivo(idx) {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border-2 border-blue-100 bg-blue-50 p-5 dark:border-blue-900/50 dark:bg-blue-950/20">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-600 text-white shadow-sm"><Bot size={22} /></div>
          <div>
            <h4 className="text-base font-extrabold text-slate-900 dark:text-white">Asistente de Picking Ticket</h4>
            <p className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">Escaneá o subí una o varias fotos/PDF del ticket (por ejemplo, sus distintas páginas). Te arma una sola tabla lista para copiar y pegar en el Excel — no guarda nada en la app.</p>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex min-h-[180px] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-blue-600 dark:hover:bg-blue-950/20"
      >
        <FileUp size={34} className="text-blue-600 dark:text-blue-300" />
        <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Tomar foto o elegir archivo(s)</span>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">PDF, JPG, PNG o WEBP · máximo 15 MB c/u · podés elegir varios juntos</span>
      </button>
      <input ref={inputRef} type="file" accept={ACCEPT} capture="environment" multiple className="hidden" onChange={(e) => { addFiles(e.target.files || []); e.target.value = ''; }} />

      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <span className="truncate">{f.name}</span>
              <button type="button" onClick={() => quitarArchivo(i)} className="shrink-0 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400">Quitar</button>
            </li>
          ))}
        </ul>
      )}

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/20 dark:text-rose-300">{error}</div>}

      <div className="flex justify-end gap-3">
        <Button type="button" variant="primary" icon={loading ? Loader2 : Bot} loading={loading} disabled={files.length === 0 || loading} onClick={onAnalyze}>
          {loading ? (progress || 'Leyendo…') : `Analizar ${files.length > 1 ? `${files.length} archivos` : 'ticket'}`}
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

async function analizarUnArchivo(file) {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/despachos/asistente/analizar-picking-ticket', { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `No se pudo analizar "${file.name}".`);
  return normalize(data);
}

export default function PickingTicketAssistantModal({ open, onClose }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [draft, setDraft] = useState(null);

  async function analyze() {
    if (files.length === 0 || loading) return;
    setLoading(true);
    setError('');
    const drafts = [];
    const fallidos = [];
    try {
      for (let i = 0; i < files.length; i++) {
        if (files.length > 1) setProgress(`Leyendo ${i + 1} de ${files.length}…`);
        try {
          drafts.push(await analizarUnArchivo(files[i]));
        } catch (err) {
          fallidos.push(`${files[i].name}: ${err.message}`);
        }
      }
      if (drafts.length === 0) throw new Error(fallidos[0] || 'No se pudo analizar ningún archivo.');
      const merged = mergeDrafts(drafts);
      if (fallidos.length > 0) {
        merged.warnings = [...merged.warnings, ...fallidos.map((msg) => ({ message: `No se pudo leer ${msg}` }))];
      }
      setDraft(merged);
    } catch (err) {
      setError(err.message || 'No se pudo analizar el ticket.');
    } finally {
      setLoading(false);
      setProgress('');
    }
  }

  function resetUpload() {
    setDraft(null);
    setFiles([]);
    setError('');
  }

  return (
    <Modal open={open} onClose={onClose} title="Asistente de Picking Ticket" subtitle="Escanea el ticket y copiá la tabla directo al Excel." size="xxl" isDirty={!!draft}>
      {draft ? (
        <ResultStep draft={draft} onBack={resetUpload} />
      ) : (
        <UploadStep files={files} setFiles={setFiles} onAnalyze={analyze} loading={loading} error={error} progress={progress} />
      )}
    </Modal>
  );
}
