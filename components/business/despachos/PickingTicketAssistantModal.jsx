import React, { useRef, useState, useCallback } from 'react';
import { Bot, FileUp, Loader2, Copy, Check, ArrowLeft, Circle, ScanLine } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import BarcodeScannerModal from './BarcodeScannerModal';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
// Vercel rechaza (413) cualquier request de más de ~4.5 MB antes de que
// llegue al servidor — este límite es de la plataforma, no del código.
const MAX_BYTES = 4 * 1024 * 1024;

// mismo orden y nombres que las columnas del Excel de Salidas del usuario,
// para que "Copiar tabla" calce de una al pegar. Cada fila ya trae mezclados
// los datos del ticket al que pertenece (fecha/ticketNumber/frm/retiradoPor)
// con los del material (itemCode/descripcion/cantidad/ubicacion) — así un
// archivo con varios tickets adentro no cruza el header de uno con las
// líneas de otro.
const COLUMNAS = [
  { key: 'fecha', label: 'FECHA DE ENTREGA' },
  { key: 'itemCode', label: 'ITEM CODE' },
  { key: 'descripcion', label: 'DESCRIPCION' },
  { key: 'cantidad', label: 'CANTIDAD DESPACHADA' },
  { key: 'ticketNumber', label: 'PT NUMBER' },
  { key: 'frm', label: 'FRM' },
  { key: 'ubicacion', label: 'UBICACIÓN' },
  { key: 'retiradoPor', label: 'RETIRADO POR' },
];

function val(field) {
  if (field && typeof field === 'object' && 'value' in field) return field.value ?? '';
  return field ?? '';
}

function conf(field) {
  if (field && typeof field === 'object' && 'confidence' in field) return Number(field.confidence) || 0;
  return 0;
}

// la "confidence" que devuelve la IA es una autoevaluación del modelo, no una
// medición real — puede decir que confía y estar mal igual. Estas validaciones
// son objetivas (por código, no por lo que la IA "cree") y bajan el semáforo
// aunque venga con confidence alta, para no depender solo de su honestidad.
const VALIDADORES = {
  fecha: (v) => /\d/.test(v) && v.trim().length >= 6,
  ticketNumber: (v) => /^\d+$/.test(v.trim()),
  cantidad: (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0;
  },
  itemCode: (v) => v.trim().length >= 3,
  descripcion: (v) => v.trim().length >= 4,
};

// semáforo por celda: rojo si está vacía, si no pasa la validación objetiva
// del campo (aunque la IA diga que confía), o si la confianza es baja;
// amarillo si es dudosa, verde solo si además de confianza alta pasa la validación
function semaforo(key, value, confidence) {
  if (!value) return 'rojo';
  const validador = VALIDADORES[key];
  if (validador && !validador(String(value))) return 'rojo';
  if (confidence >= 0.75) return 'verde';
  if (confidence >= 0.4) return 'amarillo';
  return 'rojo';
}

// aplana la respuesta ({tickets:[{header,lineas}]}) a filas listas para la
// tabla/TSV, guardando también la confianza de cada dato (para el semáforo)
// y junta los números de ticket encontrados para el resumen
function normalize(data) {
  const filas = [];
  const numeros = [];
  for (const t of data.tickets || []) {
    const header = t.header || {};
    const ticketNumber = String(val(header.ticketNumber) || '');
    const fecha = String(val(header.fecha) || '');
    const retiradoPor = String(val(header.retiradoPor) || '');
    const headerConf = {
      ticketNumber: conf(header.ticketNumber),
      fecha: conf(header.fecha),
      retiradoPor: conf(header.retiradoPor),
    };
    if (ticketNumber) numeros.push(ticketNumber);
    for (const linea of t.lineas || []) {
      filas.push({
        fecha, itemCode: String(val(linea.itemCode) || '').toUpperCase(), descripcion: String(val(linea.descripcion) || ''),
        cantidad: val(linea.cantidad) ?? '', ticketNumber, frm: String(val(linea.frm) || ''), ubicacion: String(val(linea.ubicacion) || '').toUpperCase(), retiradoPor,
        confianza: {
          ...headerConf,
          frm: conf(linea.frm),
          itemCode: conf(linea.itemCode),
          descripcion: conf(linea.descripcion),
          cantidad: conf(linea.cantidad),
          ubicacion: conf(linea.ubicacion),
        },
      });
    }
  }
  return { filas, ticketNumbers: numeros, warnings: data.warnings || [] };
}

// varios archivos (más páginas, o más tickets sueltos) subidos juntos: junta
// todas las filas y números de ticket en un solo resultado
function mergeDrafts(drafts) {
  const merged = { filas: [], ticketNumbers: [], warnings: [] };
  for (const d of drafts) {
    merged.filas.push(...d.filas);
    merged.ticketNumbers.push(...d.ticketNumbers);
    merged.warnings.push(...d.warnings);
  }
  return merged;
}

// sin fila de encabezados: se pega directo debajo de las columnas que ya
// existen en el Excel, no hace falta repetirlas
function buildTsv(draft) {
  return draft.filas.map((fila) => COLUMNAS.map((c) => String(fila[c.key] ?? '')).join('\t')).join('\n');
}

function UploadStep({ files, setFiles, onAnalyze, loading, error, progress, scannedTicketNumber, onOpenScanner }) {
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
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">PDF, JPG, PNG o WEBP · máximo 4 MB c/u · podés elegir varios juntos</span>
      </button>
      <input ref={inputRef} type="file" accept={ACCEPT} capture="environment" multiple className="hidden" onChange={(e) => { addFiles(e.target.files || []); e.target.value = ''; }} />

      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
        <Button type="button" variant="secondary" size="sm" icon={ScanLine} onClick={onOpenScanner}>
          Escanear código de barras
        </Button>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {scannedTicketNumber
            ? <>PT Number confirmado: <span className="font-extrabold text-emerald-600 dark:text-emerald-400">{scannedTicketNumber}</span></>
            : 'Opcional: el código de barras del ticket confirma el PT Number exacto, sin depender de la IA.'}
        </span>
      </div>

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

const SEMAFORO_COLOR = {
  verde: 'text-emerald-500 fill-emerald-500',
  amarillo: 'text-amber-500 fill-amber-500',
  rojo: 'text-rose-500 fill-rose-500',
};

function CeldaConSemaforo({ colKey, value, confidence, verificado }) {
  if (verificado) {
    return (
      <span className="inline-flex items-center gap-1.5" title="Confirmado escaneando el código de barras del ticket">
        <Check size={11} strokeWidth={3} className="shrink-0 text-blue-600 dark:text-blue-400" />
        <span>{value || '—'}</span>
      </span>
    );
  }
  const color = semaforo(colKey, value, confidence);
  return (
    <span className="inline-flex items-center gap-1.5">
      <Circle size={7} className={`shrink-0 ${SEMAFORO_COLOR[color]}`} />
      <span>{value || '—'}</span>
    </span>
  );
}

function ResultStep({ draft, onBack, onOpenScanner }) {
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
        <span>
          {draft.ticketNumbers.length > 0
            ? `${draft.ticketNumbers.length} ticket${draft.ticketNumbers.length === 1 ? '' : 's'} encontrado${draft.ticketNumbers.length === 1 ? '' : 's'}: ${draft.ticketNumbers.join(', ')}`
            : 'No se detectó ningún número de ticket.'}
        </span>
        <Button type="button" variant="secondary" size="sm" icon={ScanLine} onClick={onOpenScanner}>
          Confirmar con código de barras
        </Button>
      </div>

      {draft.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
          {draft.warnings.map((w, i) => <div key={i}>{w.message}</div>)}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5"><Check size={11} strokeWidth={3} className="text-blue-600 dark:text-blue-400" /> Confirmado por código de barras</span>
        <span className="inline-flex items-center gap-1.5"><Circle size={7} className="fill-emerald-500 text-emerald-500" /> Segura</span>
        <span className="inline-flex items-center gap-1.5"><Circle size={7} className="fill-amber-500 text-amber-500" /> Revisar</span>
        <span className="inline-flex items-center gap-1.5"><Circle size={7} className="fill-rose-500 text-rose-500" /> Dudosa o vacía</span>
      </div>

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
            {draft.filas.length === 0 && (
              <tr><td colSpan={COLUMNAS.length} className="px-2 py-4 text-center font-semibold text-slate-400">No se detectaron líneas.</td></tr>
            )}
            {draft.filas.map((fila, i) => (
              <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                {COLUMNAS.map((c) => (
                  <td key={c.key} className="px-2 py-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    <CeldaConSemaforo colKey={c.key} value={fila[c.key]} confidence={fila.confianza?.[c.key] ?? 0} verificado={fila.verificado?.includes(c.key)} />
                  </td>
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
          disabled={draft.filas.length === 0}
          onClick={copiarTabla}
        >
          {copied ? 'Copiado — pegalo en el Excel' : 'Copiar tabla'}
        </Button>
      </div>
    </div>
  );
}

async function analizarUnArchivo(file) {
  // chequeo previo: Vercel rechaza (413) el pedido entero si pesa más de
  // ~4.5 MB, antes de que la IA lo vea — mejor avisar de una que subirlo igual
  if (file.size > MAX_BYTES) {
    throw new Error(`"${file.name}" pesa ${(file.size / 1024 / 1024).toFixed(1)} MB — el máximo es 4 MB. Sacá la foto con menos resolución o subí menos páginas por archivo.`);
  }
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/despachos/asistente/analizar-picking-ticket', { method: 'POST', body: form });
  if (res.status === 413) {
    throw new Error(`"${file.name}" pesa demasiado para el servidor (máximo 4 MB). Sacá la foto con menos resolución o subí menos páginas por archivo.`);
  }
  let sinJson = false;
  const data = await res.json().catch(() => { sinJson = true; return {}; });
  if (!res.ok) {
    // sin cuerpo JSON = el servidor cortó la respuesta antes de tiempo (timeout de
    // la plataforma, no de la IA) — el mensaje genérico de arriba no aplica acá
    if (sinJson) throw new Error(`"${file.name}" tardó demasiado y el servidor cortó la respuesta. Probá de nuevo, o con menos páginas por archivo.`);
    throw new Error(data.error || `No se pudo analizar "${file.name}".`);
  }
  return normalize(data);
}

// pisa el ticketNumber de todas las filas con el valor exacto del código de
// barras (un código de barras se decodifica bien o no se decodifica, no hay
// término medio como con la IA) y lo marca "verificado" para que la tabla
// muestre el check en vez del semáforo en esa columna
function aplicarEscaneo(draft, scanned) {
  return {
    ...draft,
    ticketNumbers: [scanned],
    filas: draft.filas.map((fila) => ({
      ...fila,
      ticketNumber: scanned,
      verificado: [...(fila.verificado || []).filter((k) => k !== 'ticketNumber'), 'ticketNumber'],
    })),
  };
}

export default function PickingTicketAssistantModal({ open, onClose }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [draft, setDraft] = useState(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedTicketNumber, setScannedTicketNumber] = useState('');

  const handleScan = useCallback((text) => {
    setScannedTicketNumber(text);
    setScannerOpen(false);
    setDraft((prev) => (prev ? aplicarEscaneo(prev, text) : prev));
  }, []);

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
      let merged = mergeDrafts(drafts);
      if (fallidos.length > 0) {
        merged.warnings = [...merged.warnings, ...fallidos.map((msg) => ({ message: `No se pudo leer ${msg}` }))];
      }
      if (scannedTicketNumber) merged = aplicarEscaneo(merged, scannedTicketNumber);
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
    setScannedTicketNumber('');
  }

  return (
    <Modal open={open} onClose={onClose} title="Asistente de Picking Ticket" subtitle="Escanea el ticket y copiá la tabla directo al Excel." size="xxl" isDirty={!!draft}>
      {draft ? (
        <ResultStep draft={draft} onBack={resetUpload} onOpenScanner={() => setScannerOpen(true)} />
      ) : (
        <UploadStep
          files={files}
          setFiles={setFiles}
          onAnalyze={analyze}
          loading={loading}
          error={error}
          progress={progress}
          scannedTicketNumber={scannedTicketNumber}
          onOpenScanner={() => setScannerOpen(true)}
        />
      )}
      {scannerOpen && (
        <BarcodeScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} onScan={handleScan} />
      )}
    </Modal>
  );
}
