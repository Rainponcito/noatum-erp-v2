import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  FileText, Tag, Warehouse, Gauge, ListChecks, Camera, MessageSquare, PenTool, BadgeCheck,
  ChevronLeft, ChevronRight, Plus, Trash2, Save, LogOut, Loader2, CheckCircle2,
  AlertTriangle, RotateCcw, Pencil, FileDown, Mail, X, Lock, Info, ShieldCheck, Clock3, Wrench, UsersRound, Download, UploadCloud,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';
import TextArea from '@/components/ui/TextArea';
import Select from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import SignaturePad from '@/components/ui/SignaturePad';
import { displayNoatumCode } from '@/lib/helpers';
import DiscardChangesDialog from '@/components/ui/DiscardChangesDialog';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { protocolosService } from '@/lib/services/protocolosService';
import { instrumentosService } from '@/lib/services/instrumentosService';
import { useProtocoloRealtime } from '@/lib/hooks/useProtocoloRealtime';
import { PROTOCOLO_NUMERO_EDIT_ROLES, PROTOCOLO_REOPEN_ROLES, PROTOCOLO_UPDATE_MATERIAL_ROLES, PROTOCOLO_PDF_DELETE_ROLES, PROTOCOLO_CORREO_DELETE_ROLES, ROLES } from '@/lib/permissions';
import { useAIAssistantContext } from '@/components/ui/AIAssistantContext';

const DEFAULT_FIRMAS = (user, today) => [
  { rol: 'Técnico Noatum', nombre: user?.name || '', fecha: today },
  { rol: 'Supervisor Noatum', nombre: '', fecha: '' },
  { rol: 'Toma de conocimiento (cliente)', nombre: '', fecha: '' },
];

const ESTADO_STYLES = {
  BORRADOR: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
  EN_PROCESO: 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700',
  FINALIZADO: 'bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
  APROBADO: 'bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
  RECHAZADO: 'bg-rose-100 dark:bg-rose-900 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700',
  REABIERTO: 'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700',
};

// ---------------------------------------------------------------------
// Protocolo Digital de Preservación — libro digital único, persistido en
// Supabase (tablas protocolos_preservacion / protocolo_instrumentos /
// protocolo_actividades / protocolo_evidencias / protocolo_aprobaciones /
// protocolo_historial, ver supabase/migrations/2026_sprint_maestro_*.sql).
// Ya no usa localStorage como fuente de verdad — el borrador se
// autoguarda en el servidor, así que se puede continuar desde otro
// dispositivo con la misma cuenta.
// ---------------------------------------------------------------------

const CATEGORIAS_ALMACENAMIENTO = [
  'Almacenamiento en el exterior',
  'Almacenamiento en exterior, cubierto al aire libre, sobre suelo firme y drenado',
  'Almacenamiento en el exterior con Heater',
  'Almacenamiento en interior',
  'Almacenamiento con clima controlado',
];

// Nomenclatura de trabajos realizados (checkboxes L/G/C/I/M/R del
// formato físico REG-PRE-001) — mismo listado sembrado en el catálogo
// maestro (categoria "trabajosRealizados", ver
// 2026_catalogo_maestro_preservacion.sql). Se deja fijo acá en vez de
// leerlo del catálogo porque el PDF debe reproducir exactamente esta
// tabla de 6 filas del documento físico; el catálogo queda como fuente
// de verdad administrable para el resto del ERP, no para esta grilla.
const TRABAJOS_REALIZADOS = [
  { codigo: 'L', label: 'Limpieza' },
  { codigo: 'G', label: 'Giro de Eje' },
  { codigo: 'C', label: 'Conexión Heater' },
  { codigo: 'I', label: 'Inspección Visual' },
  { codigo: 'M', label: 'Medición de Aislación' },
  { codigo: 'R', label: 'Resguardo / Tapado' },
];

// Input compacto para celdas de tabla tipo grilla (Instrumentos) — se
// usa <input> nativo en vez del TextInput compartido a propósito: acá
// necesitamos anular por completo el borde/padding/mayúsculas por
// defecto de TextInput, y mezclar overrides de clases Tailwind con
// TextInput es frágil (el orden de las utilities en el CSS generado no
// sigue el orden del className, así que un override puede perder contra
// la clase base sin previo aviso).
function TableCellInput({ error, className = '', ...props }) {
  return (
    <input
      {...props}
      className={`w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-xs font-semibold uppercase text-slate-800 dark:text-slate-100 outline-none transition-colors focus:border-blue-500 focus:bg-blue-50/60 focus:ring-1 focus:ring-blue-500/30 dark:focus:bg-blue-950/30 disabled:cursor-not-allowed disabled:opacity-60 ${error ? 'border-rose-400 dark:border-rose-700' : ''} ${className}`}
    />
  );
}

function SectionPanel({ title, subtitle, children, actions }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0b1220]/80">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-900 dark:text-white">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

function ProtocoloBenefit({ icon: Icon, title, text, tone }) {
  const tones = {
    blue: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
    emerald: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
    purple: 'bg-violet-500/10 text-violet-500 border-violet-500/20',
  };
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tones[tone] || tones.blue}`}>
        <Icon size={18} />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-black text-slate-800 dark:text-slate-200">{title}</p>
        <p className="mt-1 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">{text}</p>
      </div>
    </div>
  );
}

function FieldGrid({ children, cols = 'lg:grid-cols-2' }) {
  return <div className={`grid grid-cols-1 gap-3 sm:gap-4 ${cols}`}>{children}</div>;
}

const SECTIONS = [
  { key: 'generales', label: 'Datos generales', icon: FileText },
  { key: 'identificacion', label: 'Identificación del material', icon: Tag },
  { key: 'almacenamiento', label: 'Condiciones de almacenamiento', icon: Warehouse },
  { key: 'instrumentos', label: 'Instrumentos utilizados', icon: Gauge },
  { key: 'actividades', label: 'Actividades del protocolo', icon: ListChecks },
  { key: 'evidencias', label: 'Evidencias', icon: Camera },
  { key: 'observaciones', label: 'Observaciones', icon: MessageSquare },
  { key: 'firmas', label: 'Firmas', icon: PenTool },
  { key: 'aprobacion', label: 'Revisión, PDF y correo', icon: BadgeCheck },
];

// Fuerza la descarga inmediata del PDF apenas se genera, en vez de dejar
// que el usuario tenga que ir a buscar el link a la lista de versiones —
// "Genera PDF → no descarga" era justo la queja original. Un <a download>
// disparado por script funciona igual que un clic real del usuario.
function descargarPdf(url, nombreArchivo) {
  if (!url) return false;
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo || 'protocolo.pdf';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

function compressImage(file, maxDim = 1400, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('No se pudo decodificar la imagen'));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDim) { height = Math.round((height * maxDim) / width); width = maxDim; }
        else if (height > maxDim) { width = Math.round((width * maxDim) / height); height = maxDim; }
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function EvidenciaUploader({ categoria, actividadId, evidencias, onUpload, onDelete, canDelete, disabled }) {
  const inputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const [pendingUploads, setPendingUploads] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(null);
  const dragCounter = useRef(0);
  const items = evidencias.filter((e) => e.categoria === categoria && (actividadId ? e.actividad_id === actividadId : !e.actividad_id));
  const displayItems = [...items, ...pendingUploads];
  const preview = previewIdx !== null ? items[previewIdx] : null;

  async function processFiles(fileList, mode = 'upload') {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;

    for (const file of files) {
      const localId = `pending_${Date.now()}_${file.name}_${Math.random().toString(36).slice(2)}`;
      const dataUrl = await compressImage(file);
      setPendingUploads((prev) => [...prev, { id: localId, url: dataUrl, nombre_archivo: file.name, pending: true, categoria, actividad_id: actividadId || null }]);
      onUpload({ categoria, actividadId, data: dataUrl, nombreArchivo: file.name })
        .then(() => setPendingUploads((prev) => prev.filter((item) => item.id !== localId)))
        .catch(() => setPendingUploads((prev) => prev.map((item) => item.id === localId ? { ...item, pending: false, failed: true } : item)));
    }
  }

  async function handleFiles(e, mode = 'upload') {
    await processFiles(e.target.files, mode);
    if (inputRef.current) inputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  }

  // Arrastrar y soltar: dragCounter cuenta enter/leave de los hijos (el
  // dragleave del contenedor dispara también al pasar sobre un hijo suyo)
  // para no "apagar" el resaltado hasta que el puntero realmente sale del
  // uploader completo.
  function handleDragEnter(e) {
    e.preventDefault();
    if (disabled) return;
    dragCounter.current += 1;
    setDragActive(true);
  }
  function handleDragOver(e) {
    e.preventDefault();
  }
  function handleDragLeave(e) {
    e.preventDefault();
    if (disabled) return;
    dragCounter.current = Math.max(0, dragCounter.current - 1);
    if (dragCounter.current === 0) setDragActive(false);
  }
  async function handleDrop(e) {
    e.preventDefault();
    dragCounter.current = 0;
    setDragActive(false);
    if (disabled) return;
    await processFiles(e.dataTransfer?.files, 'upload');
  }

  // Pegar con Ctrl+V: el botón "Añadir" ya es focuseable de forma nativa,
  // así que alcanza con un click previo (o tab) para que reciba el evento.
  async function handlePaste(e) {
    if (disabled) return;
    const clipboardItems = e.clipboardData?.items;
    if (!clipboardItems) return;
    const files = [];
    for (const item of clipboardItems) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length) {
      e.preventDefault();
      await processFiles(files, 'upload');
    }
  }

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`flex flex-wrap gap-2.5 rounded-xl p-1.5 -m-1.5 transition-colors ${dragActive ? 'bg-blue-50 dark:bg-blue-950/20 ring-2 ring-blue-400 dark:ring-blue-600' : ''}`}
    >
      {displayItems.map((ev, idx) => (
        <div key={ev.id} className="relative h-20 w-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 shadow-sm overflow-hidden">
          {ev.url ? (
            <button type="button" onClick={() => !ev.pending && !ev.failed && setPreviewIdx(idx)} className="h-full w-full cursor-zoom-in">
              <img src={ev.url} alt={ev.nombre_archivo} className="h-full w-full object-cover transition-transform duration-200 hover:scale-105" />
            </button>
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[9px] text-slate-400 text-center px-1">Sin vista previa</div>
          )}
          {canDelete && !ev.pending && !ev.failed && (
            <button type="button" onClick={() => onDelete(ev.id)} className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-lg bg-red-600 text-white shadow-sm hover:bg-red-700 transition border border-white dark:border-slate-950 cursor-pointer min-h-[30px] min-w-[30px]">
              <X size={12} strokeWidth={2.5} />
            </button>
          )}
          {ev.pending && <span className="absolute bottom-1 left-1 rounded-md bg-blue-600 px-1.5 py-0.5 text-[8px] font-black uppercase text-white shadow-sm">Subiendo</span>}
          {ev.failed && <span className="absolute bottom-1 left-1 rounded-md bg-rose-600 px-1.5 py-0.5 text-[8px] font-black uppercase text-white shadow-sm">Reintentar</span>}
        </div>
      ))}
      {!disabled && (
        <>
          <label onPaste={handlePaste}
            title="Subir imágenes desde el dispositivo"
            className="flex h-20 w-20 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-350 bg-slate-50 text-slate-550 transition select-none min-h-[44px] dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400 cursor-pointer hover:border-blue-600 hover:text-blue-600 dark:hover:border-blue-500 dark:hover:text-blue-400">
            <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleFiles(e, 'upload')} />
            <UploadCloud size={18} />
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Subir</span>
          </label>
          <label onPaste={handlePaste}
            title="Tomar foto con la cámara"
            className="flex h-20 w-20 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50 text-blue-600 transition select-none min-h-[44px] dark:border-blue-800 dark:bg-blue-950/20 dark:text-blue-300 cursor-pointer hover:border-blue-600 hover:bg-blue-100 dark:hover:border-blue-500 dark:hover:bg-blue-950/40">
            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handleFiles(e, 'camera')} />
            <Camera size={18} />
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Cámara</span>
          </label>
        </>
      )}

      {preview && (
        <div
          // Sin backdrop-blur: con el fondo ya al 95% de opacidad casi no
          // se nota, pero es una de las propiedades CSS más caras de
          // pintar (ver el mismo criterio en Card.jsx) — a pantalla
          // completa era la principal causa de que abrir este visor se
          // sintiera con frames perdidos, sobre todo con el Protocolo
          // Digital ya abierto detrás.
          className="fixed inset-0 z-[80] flex flex-col bg-slate-950/95 text-white animate-fade-in"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreviewIdx(null);
          }}
        >
          <div className="flex min-h-[64px] items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-black">{preview.nombre_archivo || 'Evidencia fotográfica'}</p>
              <p className="text-xs font-semibold text-slate-400">{previewIdx + 1} de {items.length}</p>
            </div>
            <div className="flex items-center gap-2">
              <a href={preview.url} target="_blank" rel="noreferrer" className="flex min-h-[40px] items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-black text-slate-200 transition-colors hover:bg-white/10">
                <Download size={15} /> Abrir
              </a>
              <button type="button" onClick={() => setPreviewIdx(null)} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/10 hover:text-white" aria-label="Cerrar visor">
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center p-4 sm:p-8">
            {items.length > 1 && (
              <button type="button" onClick={() => setPreviewIdx((i) => (i <= 0 ? items.length - 1 : i - 1))} className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20" aria-label="Imagen anterior">
                <ChevronLeft size={24} />
              </button>
            )}
            <img src={preview.url} alt={preview.nombre_archivo} className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl shadow-black/60" />
            {items.length > 1 && (
              <button type="button" onClick={() => setPreviewIdx((i) => (i >= items.length - 1 ? 0 : i + 1))} className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20" aria-label="Imagen siguiente">
                <ChevronRight size={24} />
              </button>
            )}
          </div>

          {items.length > 1 && (
            <div className="border-t border-white/10 px-4 py-3">
              <div className="mx-auto flex max-w-5xl gap-2 overflow-x-auto pb-1 scrollbar-thin scrollbar-thumb-white/20">
                {items.map((ev, idx) => (
                  <button key={ev.id} type="button" onClick={() => setPreviewIdx(idx)} className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border transition-all ${idx === previewIdx ? 'border-blue-400 ring-2 ring-blue-400/40' : 'border-white/10 opacity-60 hover:opacity-100'}`}>
                    <img src={ev.url} alt={ev.nombre_archivo} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProtocoloDigitalModal({ open, onClose, item, user, today, showToast }) {
  const [sectionIdx, setSectionIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [protocolo, setProtocolo] = useState(null);
  const [instrumentos, setInstrumentos] = useState([]);
  const [instrumentosCatalogo, setInstrumentosCatalogo] = useState([]);
  const [actividades, setActividades] = useState([]);
  const [evidencias, setEvidencias] = useState([]);
  const [aprobaciones, setAprobaciones] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState('idle'); // idle | saving | saved | error
  const [errorMsg, setErrorMsg] = useState('');
  const [numeroEditando, setNumeroEditando] = useState(false);
  const infoBarRef = useRef(null);
  const [navTop, setNavTop] = useState(56);
  const { setActiveProtocolo } = useAIAssistantContext();
  const [reabrirMotivo, setReabrirMotivo] = useState(null); // string cuando el diálogo está abierto
  const [correoTo, setCorreoTo] = useState('');
  const [correoEnviando, setCorreoEnviando] = useState(false);
  const [pdfs, setPdfs] = useState([]);
  const [correoHistorial, setCorreoHistorial] = useState({ configurado: false, historial: [] });
  const autosaveTimer = useRef(null);

  const isFinalizado = protocolo && ['FINALIZADO', 'APROBADO'].includes(protocolo.estado);
  // Soporte tiene acceso absoluto a todo el sistema (ver requireRole.js —
  // los endpoints de estas acciones lo dejan pasar sin mirar la lista de
  // roles), pero ninguna de estas listas lo incluye — sin este bypass acá,
  // los botones se escondían aunque el servidor igual lo permitiera.
  const esSoporte = user?.role === ROLES.SOPORTE;
  const puedeEditarNumero = esSoporte || PROTOCOLO_NUMERO_EDIT_ROLES.includes(user?.role);
  const puedeReabrir = esSoporte || PROTOCOLO_REOPEN_ROLES.includes(user?.role);
  const puedeActualizarFicha = esSoporte || PROTOCOLO_UPDATE_MATERIAL_ROLES.includes(user?.role);
  const puedeEliminarPdf = esSoporte || PROTOCOLO_PDF_DELETE_ROLES.includes(user?.role);
  const puedeEliminarCorreo = esSoporte || PROTOCOLO_CORREO_DELETE_ROLES.includes(user?.role);

  // Carga inicial: reutiliza un protocolo BORRADOR/EN_PROCESO ya existente
  // para este material si lo hay, o crea uno nuevo (con número automático
  // asignado por la base de datos).
  useEffect(() => {
    if (!open || !item?.id) return;
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    (async () => {
      try {
        const existentes = await protocolosService.listar({ itemId: item.id });
        const abierto = existentes.find((p) => ['BORRADOR', 'EN_PROCESO', 'REABIERTO'].includes(p.estado));
        const finalizado = !abierto ? existentes.find((p) => ['FINALIZADO', 'APROBADO'].includes(p.estado)) : null;
        const base = abierto || finalizado || (await protocolosService.crear(item.id));
        const detalle = await protocolosService.obtener(base.id);
        if (cancelled) return;
        setProtocolo(detalle);
        setInstrumentos(detalle.instrumentos);
        setActividades(detalle.actividades);
        setEvidencias(detalle.evidencias);
        setAprobaciones(detalle.aprobaciones);
        setSectionIdx(0);
        setDirty(false);
        setSaveStatus('idle');
        const [pdfList, correoInfo] = await Promise.all([
          protocolosService.listarPdfs(base.id).catch(() => []),
          protocolosService.historialCorreo(base.id).catch(() => ({ configurado: false, historial: [] })),
        ]);
        if (cancelled) return;
        setPdfs(pdfList);
        setCorreoHistorial(correoInfo);
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, item?.id]);

  // Sincronización en tiempo real vía Supabase Realtime (Postgres
  // Changes, ver lib/hooks/useProtocoloRealtime.js): sin esto, una firma
  // o evidencia cargada desde otro dispositivo (ej. firmar en PC mientras
  // alguien mira el mismo protocolo en una tablet) no aparecía hasta
  // recargar la página entera. Reemplaza el sondeo fijo de 6 segundos que
  // tenía esto antes — ahora el refetch se dispara solo cuando de verdad
  // cambió algo en la base (evento realtime), no a ciegas cada N
  // segundos.
  //
  // Se salta por completo mientras `dirty` es true (hay cambios locales
  // sin guardar todavía, ej. escribiendo en un campo de texto) para nunca
  // pisar lo que el usuario está tipeando con datos más viejos del
  // servidor — apenas termina el autoguardado debounced, `dirty` vuelve a
  // false y el próximo evento sí refresca. Las firmas (SignaturePad) y
  // evidencias no pasan por `dirty`: se guardan al instante contra su
  // propio endpoint, así que refrescarlas acá nunca choca con una edición
  // en curso.
  const refetchProtocolo = useCallback(async () => {
    if (!protocolo?.id || dirty) return;
    try {
      const detalle = await protocolosService.obtener(protocolo.id);
      setProtocolo(detalle);
      setInstrumentos(detalle.instrumentos);
      setActividades(detalle.actividades);
      setEvidencias(detalle.evidencias);
      setAprobaciones(detalle.aprobaciones);
    } catch {
      // Un fallo puntual no debe interrumpir la sesión — el próximo
      // evento realtime (o la reconexión automática) vuelve a intentarlo.
    }
  }, [protocolo?.id, dirty]);

  const realtimeStatus = useProtocoloRealtime({
    enabled: open && !!protocolo?.id && !isFinalizado,
    protocoloId: protocolo?.id,
    onChange: refetchProtocolo,
  });

  // Catálogo maestro de instrumentos: se carga una sola vez al abrir el
  // protocolo para poblar el selector de "Instrumento" — autocompleta y
  // bloquea marca/modelo/serie/certificado/calibración porque esos datos
  // pertenecen al instrumento físico, no al protocolo (ver
  // supabase/migrations/2026_catalogo_maestro_preservacion.sql).
  useEffect(() => {
    if (!open) return;
    instrumentosService.getAll().then(setInstrumentosCatalogo).catch(() => setInstrumentosCatalogo([]));
  }, [open]);

  const persist = useCallback(async (overrides = {}) => {
    if (!protocolo || isFinalizado) return;
    setSaveStatus('saving');
    try {
      const payload = {
        datos_generales: protocolo.datos_generales,
        identificacion: protocolo.identificacion,
        condiciones_almacenamiento: protocolo.condiciones_almacenamiento,
        observaciones: protocolo.observaciones,
        instrumentos,
        actividades,
        aprobaciones,
        estado: protocolo.estado === 'BORRADOR' ? 'EN_PROCESO' : undefined,
        ...overrides,
      };
      const updated = await protocolosService.guardar(protocolo.id, payload);
      setProtocolo((prev) => ({ ...prev, ...updated }));
      setSaveStatus('saved');
      setDirty(false);
    } catch (err) {
      setSaveStatus('error');
      setErrorMsg(err.message);
    }
  }, [protocolo, instrumentos, actividades, aprobaciones, isFinalizado]);

  // Autoguardado: espera 1.2s de inactividad antes de mandar el PATCH,
  // para no pegarle al servidor en cada tecla.
  useEffect(() => {
    if (!dirty || !protocolo || isFinalizado) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => { persist(); }, 1200);
    return () => clearTimeout(autosaveTimer.current);
  }, [dirty, persist, protocolo, isFinalizado]);

  const updateProtocolo = (path, value) => {
    setDirty(true);
    setProtocolo((prev) => ({ ...prev, [path]: value }));
  };

  const updateActividad = (id, field, value) => {
    setDirty(true);
    setActividades((prev) => prev.map((a) => (a.id === id ? { ...a, [field]: value } : a)));
  };

  const updateInstrumento = (idx, field, value) => {
    setDirty(true);
    setInstrumentos((prev) => prev.map((inst, i) => (i === idx ? { ...inst, [field]: value } : inst)));
  };

  // Seleccionar un instrumento del catálogo maestro copia (snapshot) sus
  // datos a la fila del protocolo y bloquea esos campos — no se vuelven a
  // escribir a mano. Elegir "Escribir manualmente" limpia el vínculo y
  // deja los campos editables de nuevo, sin borrar lo que ya había.
  const selectInstrumentoCatalogo = (idx, catalogoId) => {
    setDirty(true);
    if (!catalogoId) {
      setInstrumentos((prev) => prev.map((inst, i) => (i === idx ? { ...inst, instrumento_catalogo_id: null } : inst)));
      return;
    }
    const cat = instrumentosCatalogo.find((c) => c.id === catalogoId);
    if (!cat) return;
    setInstrumentos((prev) => prev.map((inst, i) => (i === idx ? {
      ...inst,
      instrumento_catalogo_id: cat.id,
      instrumento: cat.nombre || '',
      marca: cat.marca || '',
      modelo: cat.modelo || '',
      serie: cat.numero_serie || '',
      certificado: cat.numero_certificado || '',
      fecha_vencimiento_calibracion: cat.fecha_calibracion || '',
    } : inst)));
  };

  const addInstrumento = () => {
    setDirty(true);
    setInstrumentos((prev) => [...prev, { aplica: true, instrumento: '', marca: '', serie: '', modelo: '', certificado: '', fecha_vencimiento_calibracion: '', instrumento_catalogo_id: null }]);
  };

  const removeInstrumento = (idx) => {
    setDirty(true);
    setInstrumentos((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateFirma = (idx, field, value) => {
    setDirty(true);
    setAprobaciones((prev) => prev.map((f, i) => (i === idx ? { ...f, [field]: value } : f)));
  };

  // La firma trazada (canvas) se guarda al instante contra su propio
  // endpoint — no espera al autoguardado debounced de 1.2s como el resto
  // del formulario, para no perder el trazo si el usuario cierra el modal
  // justo después de firmar.
  const [firmandoRol, setFirmandoRol] = useState(null);
  const handleGuardarFirma = async (idx, f, dataUrl) => {
    setFirmandoRol(f.rol);
    try {
      const actualizada = await protocolosService.guardarFirma(protocolo.id, {
        rol: f.rol,
        nombre: f.nombre || user?.name || '',
        fecha: f.fecha || today,
        data: dataUrl,
      });
      setAprobaciones((prev) => {
        const base = prev.length ? prev : DEFAULT_FIRMAS(user, today);
        return base.map((row, i) => (i === idx ? { ...row, ...actualizada } : row));
      });
      showToast?.('Firma guardada.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setFirmandoRol(null);
    }
  };

  const handleBorrarFirma = async (idx, f) => {
    setFirmandoRol(f.rol);
    try {
      const actualizada = await protocolosService.borrarFirma(protocolo.id, f.rol);
      setAprobaciones((prev) => {
        const base = prev.length ? prev : DEFAULT_FIRMAS(user, today);
        return base.map((row, i) => (i === idx ? { ...row, ...actualizada } : row));
      });
      showToast?.('Firma eliminada.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setFirmandoRol(null);
    }
  };

  const handleUploadEvidencia = async ({ categoria, actividadId, data, nombreArchivo }) => {
    const nueva = await protocolosService.subirEvidencia(protocolo.id, { categoria, actividadId, data, nombreArchivo });
    setEvidencias((prev) => [...prev, { ...nueva, url: nueva.url || data }]);
  };

  // Id de la evidencia pendiente de confirmación de borrado (abre el
  // diálogo propio) y flag de request en vuelo (spinner + anti doble clic).
  const [evidenciaAEliminar, setEvidenciaAEliminar] = useState(null);
  const [eliminandoEvidencia, setEliminandoEvidencia] = useState(false);
  const handleDeleteEvidencia = (evidenciaId) => setEvidenciaAEliminar(evidenciaId);
  const confirmarDeleteEvidencia = async () => {
    if (!evidenciaAEliminar || eliminandoEvidencia) return;
    setEliminandoEvidencia(true);
    try {
      await protocolosService.eliminarEvidencia(protocolo.id, evidenciaAEliminar);
      setEvidencias((prev) => prev.filter((e) => e.id !== evidenciaAEliminar));
      setEvidenciaAEliminar(null);
      showToast?.('Evidencia eliminada.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setEliminandoEvidencia(false);
    }
  };

  const handleGuardar = async () => {
    if (saveStatus === 'saving') return;
    await persist();
    showToast?.('Progreso del protocolo guardado.');
  };

  const [finalizando, setFinalizando] = useState(false);
  // Cuando el backend rechaza el cierre por CALIBRACION_VENCIDA y el rol
  // actual sí puede forzarlo (solo Admin), se guarda acá el mensaje para
  // mostrar el diálogo de autorización — si el rol no puede forzar, el
  // error simplemente se muestra como toast y no hay forma de continuar.
  const [calibracionVencidaConfirm, setCalibracionVencidaConfirm] = useState(null);

  const finalizarProtocolo = async ({ forzarCalibracionVencida = false } = {}) => {
    if (finalizando) return;
    setFinalizando(true);
    try {
      if (dirty) await persist();
      const finalizado = await protocolosService.finalizar(protocolo.id, { forzarCalibracionVencida });
      setProtocolo((prev) => ({ ...prev, ...finalizado }));
      setCalibracionVencidaConfirm(null);
      showToast?.('Protocolo finalizado correctamente.');
      // Flujo automático al finalizar: generar el PDF, descargarlo de
      // inmediato (la copia en Supabase/R2 ya queda guardada por el
      // propio endpoint) y recién ahí avisar del éxito completo — sin que
      // el usuario tenga que ir a buscarlo a la lista de versiones.
      try {
        const pdf = await protocolosService.generarPdf(protocolo.id);
        setPdfs((prev) => [pdf, ...prev]);
        const descargado = descargarPdf(pdf.url, `${finalizado.numero_protocolo || protocolo.numero_protocolo || 'protocolo'}.pdf`);
        showToast?.(pdf.persisted === false ? 'PDF generado y descargado. No quedó guardado como versión histórica.' : (descargado ? 'PDF generado y descargado.' : 'PDF generado, pero no se pudo iniciar la descarga automática.'), pdf.persisted === false || !descargado ? 'warning' : 'success');
      } catch (pdfErr) {
        showToast?.(`El protocolo se finalizó, pero falló la generación del PDF: ${pdfErr.message}`, 'warning');
      }
      setSectionIdx(SECTIONS.length - 1);
    } catch (err) {
      if (err.code === 'CALIBRACION_VENCIDA' && err.puedeForzar) {
        setCalibracionVencidaConfirm(err.message);
      } else {
        showToast?.(err.message, 'error');
      }
    } finally {
      setFinalizando(false);
    }
  };

  const handleFinalizar = () => finalizarProtocolo();

  const handleReabrir = async () => {
    if (!reabrirMotivo || !reabrirMotivo.trim()) {
      showToast?.('El motivo de reapertura es obligatorio', 'error');
      return;
    }
    try {
      const reabierto = await protocolosService.reabrir(protocolo.id, reabrirMotivo.trim());
      setProtocolo((prev) => ({ ...prev, ...reabierto }));
      setReabrirMotivo(null);
      showToast?.('Protocolo reabierto. Ya se puede editar.');
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  // Formulario del modal propio "Editar número de protocolo" (reemplaza a
  // los window.prompt encadenados): número nuevo + motivo obligatorio.
  const [numeroForm, setNumeroForm] = useState({ numero: '', motivo: '' });
  const [numeroGuardando, setNumeroGuardando] = useState(false);
  const [numeroErrores, setNumeroErrores] = useState({});
  const abrirEditarNumero = () => {
    setNumeroForm({ numero: protocolo.numero_protocolo || '', motivo: '' });
    setNumeroErrores({});
    setNumeroEditando(true);
  };
  const handleEditarNumero = async () => {
    if (numeroGuardando) return;
    const errs = {};
    const numeroNuevo = numeroForm.numero.trim();
    const motivo = numeroForm.motivo.trim();
    if (!numeroNuevo) errs.numero = 'El número es obligatorio';
    else if (numeroNuevo === protocolo.numero_protocolo) errs.numero = 'Es el mismo número actual';
    if (!motivo) errs.motivo = 'El motivo del cambio es obligatorio';
    setNumeroErrores(errs);
    if (Object.keys(errs).length) return;
    setNumeroGuardando(true);
    try {
      const updated = await protocolosService.editarNumero(protocolo.id, numeroNuevo, motivo);
      setProtocolo((prev) => ({ ...prev, ...updated }));
      showToast?.('Número de protocolo actualizado.');
      setNumeroEditando(false);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setNumeroGuardando(false);
    }
  };

  const handleGenerarPdf = async () => {
    try {
      const pdf = await protocolosService.generarPdf(protocolo.id);
      setPdfs((prev) => [pdf, ...prev]);
      const descargado = descargarPdf(pdf.url, `${protocolo.numero_protocolo || 'protocolo'}.pdf`);
      showToast?.(pdf.persisted === false ? 'PDF generado y descargado. No quedó guardado como versión histórica.' : (descargado ? 'PDF generado y descargado.' : 'PDF generado, pero no se pudo iniciar la descarga automática.'), pdf.persisted === false || !descargado ? 'warning' : 'success');
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  // Id de la versión de PDF pendiente de confirmación de borrado y flag de
  // request en vuelo. Las versiones `persisted: false` son fallback local
  // cuando R2 falla, así que se eliminan solo del estado del modal.
  const [pdfAEliminar, setPdfAEliminar] = useState(null);
  const [eliminandoPdf, setEliminandoPdf] = useState(false);
  const confirmarDeletePdf = async () => {
    if (!pdfAEliminar || eliminandoPdf) return;
    setEliminandoPdf(true);
    try {
      const target = pdfs.find((p) => p.id === pdfAEliminar);
      if (target?.persisted !== false) {
        await protocolosService.eliminarPdf(protocolo.id, pdfAEliminar);
      }
      setPdfs((prev) => prev.filter((p) => p.id !== pdfAEliminar));
      setPdfAEliminar(null);
      showToast?.(target?.persisted === false ? 'PDF quitado de la lista local.' : 'Versión de PDF eliminada.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setEliminandoPdf(false);
    }
  };

  // Misma lógica para una entrada del historial de envío de correo (solo
  // Admin — ver puedeEliminarCorreo).
  const [correoHistorialAEliminar, setCorreoHistorialAEliminar] = useState(null);
  const [eliminandoCorreoHistorial, setEliminandoCorreoHistorial] = useState(false);
  const confirmarDeleteCorreoHistorial = async () => {
    if (!correoHistorialAEliminar || eliminandoCorreoHistorial) return;
    setEliminandoCorreoHistorial(true);
    try {
      await protocolosService.eliminarHistorialCorreo(protocolo.id, correoHistorialAEliminar);
      setCorreoHistorial((prev) => ({ ...prev, historial: prev.historial.filter((h) => h.id !== correoHistorialAEliminar) }));
      setCorreoHistorialAEliminar(null);
      showToast?.('Entrada del historial de correo eliminada.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setEliminandoCorreoHistorial(false);
    }
  };

  const handleEnviarCorreo = async () => {
    const destinatarios = correoTo.split(',').map((s) => s.trim()).filter(Boolean);
    if (!destinatarios.length) { showToast?.('Ingresa al menos un destinatario', 'error'); return; }
    setCorreoEnviando(true);
    try {
      const resultado = await protocolosService.enviarCorreo(protocolo.id, { destinatarios });
      setCorreoHistorial((prev) => ({ ...prev, historial: [resultado, ...prev.historial] }));
      if (resultado.estado === 'ENVIADO') showToast?.('Correo enviado correctamente.');
      else if (resultado.estado === 'PENDIENTE') showToast?.(resultado.mensaje_proveedor || 'El correo quedó pendiente: el proveedor no está configurado todavía.', 'warning');
      else showToast?.(`Error al enviar: ${resultado.mensaje_proveedor || 'revisa la configuración de correo.'}`, 'error');
      const pdfList = await protocolosService.listarPdfs(protocolo.id).catch(() => null);
      if (pdfList) setPdfs(pdfList);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setCorreoEnviando(false);
    }
  };

  const [confirmandoSalir, setConfirmandoSalir] = useState(false);
  const handleSalir = () => {
    if (dirty) setConfirmandoSalir(true);
    else onClose();
  };

  const progress = useMemo(() => Math.round(((sectionIdx + 1) / SECTIONS.length) * 100), [sectionIdx]);

  // La barra de material (sticky) tiene alto variable — se ajusta según
  // el ancho de pantalla y si el texto hace wrap a 2 líneas. Medimos su
  // alto real para que la barra de secciones se pegue justo debajo, sin
  // superponerse ni dejar un hueco, en vez de asumir un valor fijo.
  useEffect(() => {
    const medir = () => {
      if (infoBarRef.current) setNavTop(infoBarRef.current.offsetHeight);
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [protocolo?.numero_protocolo, item, isFinalizado]);

  // Le avisa al asistente flotante de IA (montado una sola vez en
  // app/page.js) que hay un Protocolo Digital abierto, para que sus
  // acciones rápidas ("Analizar protocolo actual", etc.) sepan qué id
  // mandarle al backend — nunca se manda el contenido del protocolo en
  // sí, solo el id, y el backend lo relee de Supabase (ver
  // app/api/protocolos/[id]/analizar-ia/route.js).
  useEffect(() => {
    if (!open || !protocolo) return;
    setActiveProtocolo({ id: protocolo.id, numero: protocolo.numero_protocolo });
    return () => setActiveProtocolo(null);
  }, [open, protocolo?.id, protocolo?.numero_protocolo, setActiveProtocolo]);
  const section = SECTIONS[sectionIdx];

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose} size="full" isDirty={dirty} title="Protocolo Digital de Preservación" subtitle="REG-PRE-001" contentClassName="!p-0">
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-400">
          <Loader2 size={28} className="animate-spin" />
          <p className="text-sm font-semibold">Cargando protocolo…</p>
        </div>
      ) : errorMsg && !protocolo ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
          <AlertTriangle size={28} className="text-rose-500" />
          <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{errorMsg}</p>
          <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        </div>
      ) : (
        <div className="min-h-full bg-slate-100 text-slate-900 dark:bg-[#070b14] dark:text-slate-100">
          <div className="relative overflow-hidden border-b border-slate-200 bg-[radial-gradient(circle_at_top_left,rgba(37,99,235,0.18),transparent_34%),linear-gradient(135deg,#ffffff_0%,#f8fafc_48%,#edf4ff_100%)] px-4 py-4 dark:border-slate-800 dark:bg-[radial-gradient(circle_at_top_left,rgba(59,130,246,0.22),transparent_32%),linear-gradient(135deg,#0f172a_0%,#0b1220_55%,#111827_100%)] sm:px-6">
            <div ref={infoBarRef} className="relative z-10 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
              <div className="min-w-0">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/25 bg-blue-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-blue-700 dark:text-blue-300">
                    <ShieldCheck size={13} /> REG-PRE-001
                  </span>
                  <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wide ${ESTADO_STYLES[protocolo.estado] || ESTADO_STYLES.BORRADOR}`}>
                    {protocolo.estado}
                  </span>
                  {isFinalizado && <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-300"><CheckCircle2 size={12} /> Solo lectura</span>}
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="truncate text-xl font-black tracking-tight text-slate-950 dark:text-white sm:text-2xl">Protocolo Digital de Preservación</h2>
                  <span className="hidden text-slate-300 sm:inline">/</span>
                  <span className="inline-flex items-center gap-1 font-mono text-sm font-black text-blue-700 dark:text-blue-300">
                    {protocolo.numero_protocolo}
                    {puedeEditarNumero && !isFinalizado && (
                      <button type="button" onClick={abrirEditarNumero} title="Editar número (Admin)" className="rounded-md p-1 text-slate-400 transition-colors hover:bg-blue-500/10 hover:text-blue-600">
                        <Pencil size={13} />
                      </button>
                    )}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400">
                  <span className="rounded-lg bg-white/80 px-2.5 py-1 font-mono text-slate-900 shadow-sm ring-1 ring-slate-200 dark:bg-slate-950/60 dark:text-white dark:ring-slate-800">{item ? displayNoatumCode(item) : '—'}</span>
                  <span className="rounded-lg bg-white/70 px-2.5 py-1 shadow-sm ring-1 ring-slate-200 dark:bg-slate-950/50 dark:ring-slate-800">TAG: {item?.tag || '—'}</span>
                  <span className="max-w-full truncate rounded-lg bg-white/70 px-2.5 py-1 shadow-sm ring-1 ring-slate-200 dark:bg-slate-950/50 dark:ring-slate-800 sm:max-w-[420px]">{item?.descripcion || 'Sin descripción'}</span>
                </div>
              </div>

              <div className="rounded-2xl border border-white/70 bg-white/80 p-4 shadow-xl shadow-slate-200/60 backdrop-blur dark:border-slate-700/70 dark:bg-slate-950/60 dark:shadow-black/20 lg:w-72">
                <div className="mb-2 flex items-center justify-between text-xs font-black text-slate-600 dark:text-slate-300">
                  <span>Avance del documento</span>
                  <span className="font-mono text-blue-700 dark:text-blue-300">{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-400 transition-all" style={{ width: `${progress}%` }} />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-slate-100 px-2 py-2 dark:bg-slate-900/80"><p className="text-[10px] font-bold text-slate-400">Paso</p><p className="font-mono text-sm font-black">{sectionIdx + 1}/{SECTIONS.length}</p></div>
                  <div className="rounded-xl bg-slate-100 px-2 py-2 dark:bg-slate-900/80"><p className="text-[10px] font-bold text-slate-400">PDF</p><p className="font-mono text-sm font-black">{pdfs.length}</p></div>
                  <div className="rounded-xl bg-slate-100 px-2 py-2 dark:bg-slate-900/80"><p className="text-[10px] font-bold text-slate-400">Fotos</p><p className="font-mono text-sm font-black">{evidencias.length}</p></div>
                </div>
              </div>
            </div>
          </div>

          {isFinalizado && (
            <div className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 dark:border-emerald-700 dark:bg-emerald-900/20 sm:mx-6">
              <span className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={15} /> Protocolo finalizado — solo lectura.
              </span>
              {puedeReabrir && (
                reabirActive(reabrirMotivo) ? (
                  <div className="flex items-center gap-2">
                    <input
                      autoFocus
                      value={reabrirMotivo}
                      onChange={(e) => setReabrirMotivo(e.target.value)}
                      placeholder="Motivo obligatorio…"
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                    />
                    <Button size="sm" variant="confirm" onClick={handleReabrir}>Confirmar</Button>
                    <Button size="sm" variant="secondary" onClick={() => setReabrirMotivo(null)}>Cancelar</Button>
                  </div>
                ) : (
                  <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => setReabrirMotivo('')}>Reabrir (Admin)</Button>
                )
              )}
            </div>
          )}

          <div className="grid gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[300px_1fr]">
            <nav
              className="sticky z-[9] rounded-3xl border border-slate-200 bg-white p-3 shadow-xl shadow-slate-200/70 dark:border-slate-800 dark:bg-[#0b1220] dark:shadow-black/20 lg:self-start"
              style={{ top: 16 }}
            >
              <div className="mb-3 rounded-2xl bg-slate-950 p-4 text-white dark:bg-slate-950/80">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-300">Checklist</p>
                    <p className="mt-1 text-sm font-black">Libro digital único</p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/20">
                    <FileText size={20} />
                  </div>
                </div>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-blue-400 transition-all" style={{ width: `${progress}%` }} />
                </div>
              </div>
              <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
                {SECTIONS.map((s, idx) => {
                  const Icon = s.icon;
                  const active = idx === sectionIdx;
                  return (
                    <button key={s.key} type="button" onClick={() => setSectionIdx(idx)}
                      className={`group shrink-0 lg:w-full min-h-[46px] flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs font-black whitespace-nowrap lg:whitespace-normal transition-all ${active ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/25' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900/80'}`}>
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border text-[10px] font-black ${active ? 'border-white/20 bg-white/15 text-white' : idx < sectionIdx ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-950'}`}>
                        {idx < sectionIdx ? <CheckCircle2 size={13} /> : String(idx + 1).padStart(2, '0')}
                      </span>
                      <Icon size={15} className="shrink-0 opacity-80" />
                      <span className="lg:truncate">{s.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 hidden rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/50 lg:block">
                <div className="flex items-start gap-2 text-xs font-bold leading-5 text-slate-500 dark:text-slate-400">
                  <Info size={15} className="mt-0.5 shrink-0 text-blue-500" />
                  Los cambios se guardan como borrador y quedan trazables por protocolo.
                </div>
              </div>
            </nav>

            <div className="min-w-0 space-y-4">
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
                <ProtocoloBenefit icon={Clock3} title="Autoguardado operativo" text="Trabajo continuo con estado de guardado visible y sincronización en vivo." tone="blue" />
                <ProtocoloBenefit icon={Wrench} title="Control técnico" text="Instrumentos, actividades, mediciones y evidencias en un flujo ordenado." tone="emerald" />
                <ProtocoloBenefit icon={UsersRound} title="Cierre formal" text="Firmas, PDF corporativo y correo en la última etapa del documento." tone="purple" />
              </div>
              {section.key === 'generales' && (
                <SectionPanel title="Datos generales" subtitle="Información base del protocolo y del trabajo asociado.">
                <FieldGrid>
                  <Field label="Código"><TextInput value={protocolo.datos_generales.codigo || ''} readOnly className="bg-slate-100 dark:bg-slate-950" /></Field>
                  <Field label="Título del protocolo"><TextInput value={protocolo.datos_generales.titulo || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, titulo: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Revisión"><TextInput value={protocolo.datos_generales.revision || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, revision: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Fecha del formato"><TextInput type="date" value={protocolo.datos_generales.fechaFormato || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, fechaFormato: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Obra"><TextInput value={protocolo.datos_generales.obra || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, obra: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="PO / OC asociada"><TextInput value={protocolo.datos_generales.poOc || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, poOc: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Área"><TextInput value={protocolo.datos_generales.area || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, area: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Disciplina"><TextInput value={protocolo.datos_generales.disciplina || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, disciplina: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Tipo de mantenimiento"><TextInput value={protocolo.datos_generales.tipoMantenimiento || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, tipoMantenimiento: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Frecuencia"><TextInput value={protocolo.datos_generales.frecuencia || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, frecuencia: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Estado de bodega"><TextInput value={protocolo.datos_generales.estadoBodega || ''} onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, estadoBodega: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Proveedor"><TextInput value={protocolo.proveedor || ''} onChange={(e) => updateProtocolo('proveedor', e.target.value)} disabled={isFinalizado} /></Field>
                  <Field label="Sector / Ubicación"><TextInput value={protocolo.ubicacion || ''} onChange={(e) => updateProtocolo('ubicacion', e.target.value)} disabled={isFinalizado} /></Field>
                  <Field label="Fecha de trabajo"><TextInput type="date" value={protocolo.fecha_trabajo || ''} onChange={(e) => updateProtocolo('fecha_trabajo', e.target.value)} disabled={isFinalizado} /></Field>

                  {puedeActualizarFicha && (
                    <label className="col-span-full flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400 select-none cursor-pointer mt-1">
                      <input type="checkbox" checked={protocolo.actualizo_ficha_material} onChange={(e) => updateProtocolo('actualizo_ficha_material', e.target.checked)} disabled={isFinalizado} className="h-4 w-4 rounded border-slate-300 dark:border-slate-700" />
                      Actualizar también la ficha del material con estos datos (solo Admin)
                    </label>
                  )}
                </FieldGrid>
                </SectionPanel>
              )}

              {section.key === 'identificacion' && (
                <SectionPanel title="Identificación del material" subtitle="Datos técnicos que permiten reconocer el equipo en terreno.">
                <FieldGrid>
                  <Field label="Serie / TAG equipo"><TextInput value={protocolo.identificacion.serieTag || ''} onChange={(e) => updateProtocolo('identificacion', { ...protocolo.identificacion, serieTag: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Item Code"><TextInput value={protocolo.identificacion.itemCode || ''} onChange={(e) => updateProtocolo('identificacion', { ...protocolo.identificacion, itemCode: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Nombre del equipo"><TextInput value={protocolo.identificacion.nombreEquipo || ''} onChange={(e) => updateProtocolo('identificacion', { ...protocolo.identificacion, nombreEquipo: e.target.value })} disabled={isFinalizado} /></Field>
                  <Field label="Especificaciones de referencia"><TextArea value={protocolo.identificacion.especificaciones || ''} onChange={(e) => updateProtocolo('identificacion', { ...protocolo.identificacion, especificaciones: e.target.value })} disabled={isFinalizado} /></Field>
                </FieldGrid>
                </SectionPanel>
              )}

              {section.key === 'almacenamiento' && (
                <SectionPanel title="Condiciones de almacenamiento" subtitle="Selecciona categoría y trabajos realizados según REG-PRE-001.">
                <FieldGrid>
                  <Field label="Categoría de almacenamiento" hint="según formato REG-PRE-001">
                    <div className="space-y-2">
                      {CATEGORIAS_ALMACENAMIENTO.map((cat) => (
                        <label key={cat} className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3 cursor-pointer hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-800 dark:bg-slate-900/30 dark:hover:border-blue-700 dark:hover:bg-blue-950/20">
                          <input type="radio" name="categoria-almacenamiento" checked={protocolo.condiciones_almacenamiento.categoria === cat}
                            onChange={() => updateProtocolo('condiciones_almacenamiento', { categoria: cat })} disabled={isFinalizado} className="mt-0.5" />
                          <span className="text-sm text-slate-700 dark:text-slate-300">{cat}</span>
                        </label>
                      ))}
                    </div>
                  </Field>
                  <Field label="Nomenclatura trabajos realizados" hint="según formato REG-PRE-001">
                    <div className="space-y-2">
                      {TRABAJOS_REALIZADOS.map((t) => {
                        const seleccionados = protocolo.datos_generales.trabajosRealizados || [];
                        const checked = seleccionados.includes(t.codigo);
                        return (
                          <label key={t.codigo} className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/40">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = checked ? seleccionados.filter((c) => c !== t.codigo) : [...seleccionados, t.codigo];
                                updateProtocolo('datos_generales', { ...protocolo.datos_generales, trabajosRealizados: next });
                              }}
                              disabled={isFinalizado}
                            />
                            <span className="flex h-5 w-5 items-center justify-center rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-black text-slate-600 dark:text-slate-300">{t.codigo}</span>
                            <span className="text-sm text-slate-700 dark:text-slate-300">{t.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </Field>
                </FieldGrid>
                </SectionPanel>
              )}

              {section.key === 'instrumentos' && (
                <SectionPanel
                  title="Instrumentos utilizados"
                  subtitle="Registro de instrumentos y estado de calibración."
                  actions={!isFinalizado && <Button type="button" variant="secondary" size="sm" icon={Plus} onClick={addInstrumento}>Agregar instrumento</Button>}
                >
                <div className="space-y-4">
                  {/* Escritorio: grilla densa tipo Excel/Power BI, una fila por instrumento,
                      edición inline. No reutiliza components/ui/Table (su padding !px-5 !py-4
                      por celda está pensado para tablas de página completa, no para caber
                      dentro del ancho de un modal) — acá se prioriza densidad real. */}
                  <div className="hidden lg:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm scrollbar-thin scrollbar-thumb-slate-350 dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable]">
                    <table className="w-full min-w-[820px] table-fixed border-collapse text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-900 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                        <tr>
                          <th className="w-14 border-b border-slate-200 dark:border-slate-800 px-1 py-2.5" title="Aplica">✓</th>
                          <th className="w-[18%] border-b border-slate-200 dark:border-slate-800 px-2 py-2.5 text-left">Instrumento *</th>
                          <th className="w-[14%] border-b border-slate-200 dark:border-slate-800 px-2 py-2.5 text-left">Marca *</th>
                          <th className="w-[14%] border-b border-slate-200 dark:border-slate-800 px-2 py-2.5 text-left">Modelo</th>
                          <th className="w-[14%] border-b border-slate-200 dark:border-slate-800 px-2 py-2.5 text-left">N° Serie *</th>
                          <th className="w-[16%] border-b border-slate-200 dark:border-slate-800 px-2 py-2.5 text-left">N° Certificado</th>
                          <th className="w-[18%] border-b border-slate-200 dark:border-slate-800 px-2 py-2.5 text-left">Fecha Venc. Calibración</th>
                          {!isFinalizado && <th className="w-10 border-b border-slate-200 dark:border-slate-800 px-1 py-2.5"></th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {instrumentos.map((inst, idx) => {
                          const vencida = inst.fecha_vencimiento_calibracion && inst.fecha_vencimiento_calibracion < today;
                          const bloqueado = Boolean(inst.instrumento_catalogo_id);
                          const camposLocked = isFinalizado || bloqueado;
                          return (
                            <tr key={idx} className={`transition-colors ${vencida ? 'bg-rose-50/70 dark:bg-rose-950/20' : 'hover:bg-slate-50/60 dark:hover:bg-slate-900/40'}`}>
                              <td className="px-2 py-1.5 text-center">
                                <input type="checkbox" checked={inst.aplica !== false} onChange={(e) => updateInstrumento(idx, 'aplica', e.target.checked)} disabled={isFinalizado} className="h-4 w-4 rounded border-slate-300 dark:border-slate-700" />
                              </td>
                              <td className="px-1 py-1.5 space-y-1">
                                <div className="flex items-center gap-1">
                                  <select
                                    value={inst.instrumento_catalogo_id || ''}
                                    onChange={(e) => selectInstrumentoCatalogo(idx, e.target.value)}
                                    disabled={isFinalizado}
                                    className="w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none transition-colors focus:border-blue-500 focus:bg-blue-50/60 focus:ring-1 focus:ring-blue-500/30 dark:focus:bg-blue-950/30 disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    <option value="">Escribir manualmente…</option>
                                    {instrumentosCatalogo.map((c) => (
                                      <option key={c.id} value={c.id}>{c.nombre}{c.marca ? ` — ${c.marca}` : ''}</option>
                                    ))}
                                  </select>
                                  {bloqueado && <Lock size={12} className="shrink-0 text-slate-400" title="Datos bloqueados: vienen del catálogo de instrumentos" />}
                                </div>
                                {!bloqueado && (
                                  <TableCellInput value={inst.instrumento || ''} onChange={(e) => updateInstrumento(idx, 'instrumento', e.target.value)} placeholder="Ej: Megger" disabled={isFinalizado} />
                                )}
                              </td>
                              <td className="px-1 py-1.5"><TableCellInput value={inst.marca || ''} onChange={(e) => updateInstrumento(idx, 'marca', e.target.value)} disabled={camposLocked} /></td>
                              <td className="px-1 py-1.5"><TableCellInput value={inst.modelo || ''} onChange={(e) => updateInstrumento(idx, 'modelo', e.target.value)} disabled={camposLocked} /></td>
                              <td className="px-1 py-1.5"><TableCellInput value={inst.serie || ''} onChange={(e) => updateInstrumento(idx, 'serie', e.target.value)} disabled={camposLocked} /></td>
                              <td className="px-1 py-1.5"><TableCellInput value={inst.certificado || ''} onChange={(e) => updateInstrumento(idx, 'certificado', e.target.value)} disabled={camposLocked} /></td>
                              <td className="px-1 py-1.5">
                                <div className="flex items-center gap-1.5">
                                  <TableCellInput type="date" value={inst.fecha_vencimiento_calibracion || ''} onChange={(e) => updateInstrumento(idx, 'fecha_vencimiento_calibracion', e.target.value)} disabled={camposLocked} error={vencida} className="!normal-case min-w-0" />
                                  {vencida && <AlertTriangle size={14} className="shrink-0 text-rose-500" title="Calibración vencida" />}
                                </div>
                              </td>
                              {!isFinalizado && (
                                <td className="px-1 py-1.5 text-center">
                                  {instrumentos.length > 1 && (
                                    <button type="button" onClick={() => removeInstrumento(idx)} className="text-slate-400 hover:text-rose-600 transition-colors" aria-label="Quitar instrumento"><Trash2 size={15} /></button>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile: una tarjeta por instrumento (la tabla no es usable táctilmente a este ancho) */}
                  <div className="space-y-4 lg:hidden">
                    {instrumentos.map((inst, idx) => {
                      const vencida = inst.fecha_vencimiento_calibracion && inst.fecha_vencimiento_calibracion < today;
                      const bloqueado = Boolean(inst.instrumento_catalogo_id);
                      const camposLocked = isFinalizado || bloqueado;
                      return (
                          <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 space-y-3 relative dark:border-slate-800 dark:bg-slate-900/30">
                          {instrumentos.length > 1 && !isFinalizado && (
                            <button type="button" onClick={() => removeInstrumento(idx)} className="absolute top-3 right-3 text-rose-500 hover:text-rose-600" aria-label="Quitar instrumento"><Trash2 size={15} /></button>
                          )}
                          <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400 select-none cursor-pointer">
                            <input type="checkbox" checked={inst.aplica !== false} onChange={(e) => updateInstrumento(idx, 'aplica', e.target.checked)} disabled={isFinalizado} className="h-4 w-4 rounded border-slate-300 dark:border-slate-700" />
                            Aplica
                          </label>
                          <Field label="Instrumento" required={inst.aplica !== false}>
                            <select
                              value={inst.instrumento_catalogo_id || ''}
                              onChange={(e) => selectInstrumentoCatalogo(idx, e.target.value)}
                              disabled={isFinalizado}
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-semibold outline-none text-slate-900 dark:text-slate-100"
                            >
                              <option value="">Escribir manualmente…</option>
                              {instrumentosCatalogo.map((c) => (
                                <option key={c.id} value={c.id}>{c.nombre}{c.marca ? ` — ${c.marca}` : ''}</option>
                              ))}
                            </select>
                          </Field>
                          {!bloqueado && (
                            <Field label="Nombre del instrumento" required={inst.aplica !== false}>
                              <TextInput value={inst.instrumento || ''} onChange={(e) => updateInstrumento(idx, 'instrumento', e.target.value)} placeholder="Ej: Megger" disabled={isFinalizado} />
                            </Field>
                          )}
                          {bloqueado && (
                            <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                              <Lock size={12} /> Datos bloqueados: vienen del catálogo de instrumentos.
                            </p>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <Field label="Marca" required={inst.aplica !== false}><TextInput value={inst.marca || ''} onChange={(e) => updateInstrumento(idx, 'marca', e.target.value)} disabled={camposLocked} /></Field>
                            <Field label="Modelo"><TextInput value={inst.modelo || ''} onChange={(e) => updateInstrumento(idx, 'modelo', e.target.value)} disabled={camposLocked} /></Field>
                            <Field label="N° de serie" required={inst.aplica !== false}><TextInput value={inst.serie || ''} onChange={(e) => updateInstrumento(idx, 'serie', e.target.value)} disabled={camposLocked} /></Field>
                            <Field label="N° de certificado"><TextInput value={inst.certificado || ''} onChange={(e) => updateInstrumento(idx, 'certificado', e.target.value)} disabled={camposLocked} /></Field>
                            <Field label="Fecha venc. calibración" error={vencida ? 'Calibración vencida' : undefined}>
                              <TextInput type="date" value={inst.fecha_vencimiento_calibracion || ''} onChange={(e) => updateInstrumento(idx, 'fecha_vencimiento_calibracion', e.target.value)} disabled={camposLocked} className={vencida ? 'border-rose-500' : ''} />
                            </Field>
                          </div>
                          {vencida && (
                            <p className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400"><AlertTriangle size={13} /> Este instrumento tiene la calibración vencida.</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                </SectionPanel>
              )}

              {section.key === 'actividades' && (
                <SectionPanel title="Actividades del protocolo" subtitle="Verificación por actividad, mediciones, responsable y evidencia asociada.">
                <div className="space-y-3">
                  {actividades.map((act) => (
                    <div key={act.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-3 dark:border-slate-800 dark:bg-slate-900/30 sm:p-4">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm font-black text-slate-800 dark:text-slate-200"><span className="font-mono text-blue-600 dark:text-blue-400">{act.codigo}</span>. {act.nombre}</p>
                        <div className="flex flex-wrap gap-2">
                        {[['CUMPLE', 'Cumple'], ['NO_CUMPLE', 'No cumple'], ['NO_APLICA', 'No aplica']].map(([value, label]) => (
                          <button key={value} type="button" onClick={() => updateActividad(act.id, 'cumple', value)} disabled={isFinalizado}
                            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-colors disabled:opacity-60 ${
                              act.cumple === value
                                ? value === 'CUMPLE' ? 'bg-emerald-100 border-emerald-500 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300'
                                : value === 'NO_CUMPLE' ? 'bg-rose-100 border-rose-500 text-rose-700 dark:bg-rose-900 dark:text-rose-300'
                                : 'bg-slate-200 border-slate-400 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                            }`}>
                            {label}
                          </button>
                        ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <Field label={`Valor / medición ${act.unidad ? `(${act.unidad})` : ''}`}><TextInput value={act.valor || ''} onChange={(e) => updateActividad(act.id, 'valor', e.target.value)} placeholder="Opcional" disabled={isFinalizado} /></Field>
                        <Field label="Responsable"><TextInput value={act.responsable || ''} onChange={(e) => updateActividad(act.id, 'responsable', e.target.value)} disabled={isFinalizado} /></Field>
                        <Field label="Fecha / hora"><TextInput type="datetime-local" value={act.fecha_hora ? act.fecha_hora.slice(0, 16) : ''} onChange={(e) => updateActividad(act.id, 'fechaHora', e.target.value)} disabled={isFinalizado} /></Field>
                      </div>
                      <Field label="Observación" required={act.cumple === 'NO_CUMPLE'} error={act.cumple === 'NO_CUMPLE' && !act.observacion ? 'Obligatoria cuando no cumple' : undefined}>
                        <TextInput value={act.observacion || ''} onChange={(e) => updateActividad(act.id, 'observacion', e.target.value)} placeholder={act.cumple === 'NO_CUMPLE' ? 'Motivo obligatorio…' : 'Opcional'} disabled={isFinalizado} />
                      </Field>
                      <Field label="Evidencia fotográfica asociada">
                        <EvidenciaUploader categoria="ACTIVIDAD" actividadId={act.id} evidencias={evidencias} onUpload={handleUploadEvidencia} onDelete={handleDeleteEvidencia} canDelete={!isFinalizado} disabled={isFinalizado} />
                      </Field>
                    </div>
                  ))}
                </div>
                </SectionPanel>
              )}

              {section.key === 'evidencias' && (
                <SectionPanel title="Evidencias" subtitle="Galería de fotografías y documentos del protocolo.">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/30"><Field label="Respaldo fotográfico — Antes"><EvidenciaUploader categoria="ANTES" evidencias={evidencias} onUpload={handleUploadEvidencia} onDelete={handleDeleteEvidencia} canDelete={!isFinalizado} disabled={isFinalizado} /></Field></div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/30"><Field label="Respaldo fotográfico — Durante"><EvidenciaUploader categoria="DURANTE" evidencias={evidencias} onUpload={handleUploadEvidencia} onDelete={handleDeleteEvidencia} canDelete={!isFinalizado} disabled={isFinalizado} /></Field></div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/30"><Field label="Respaldo fotográfico — Después"><EvidenciaUploader categoria="DESPUES" evidencias={evidencias} onUpload={handleUploadEvidencia} onDelete={handleDeleteEvidencia} canDelete={!isFinalizado} disabled={isFinalizado} /></Field></div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/30 md:col-span-2 xl:col-span-3">
                    <Field label="Documentos adjuntos"><EvidenciaUploader categoria="DOCUMENTO" evidencias={evidencias} onUpload={handleUploadEvidencia} onDelete={handleDeleteEvidencia} canDelete={!isFinalizado} disabled={isFinalizado} /></Field>
                  </div>
                </div>
                </SectionPanel>
              )}

              {section.key === 'observaciones' && (
                <SectionPanel title="Observaciones" subtitle="Comentarios finales y flags de documentación.">
                <div className="space-y-4">
                  <Field label="Comentarios generales">
                    <TextArea value={protocolo.observaciones || ''} onChange={(e) => updateProtocolo('observaciones', e.target.value)} placeholder="Hallazgos, novedades, estado físico del equipo, mantenciones asociadas…" rows={8} disabled={isFinalizado} />
                  </Field>
                  <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/30 sm:grid-cols-3">
                    {[
                      ['protocoloPreservacion', 'Protocolo Preservación'],
                      ['protocoloEntrega', 'Protocolo Entrega'],
                      ['requiereVisitaVendor', 'Requiere visita Vendor'],
                    ].map(([campo, label]) => (
                      <label key={campo} className="flex min-h-[44px] items-center gap-2.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-700 dark:bg-slate-950 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={!!protocolo.datos_generales[campo]}
                          onChange={(e) => updateProtocolo('datos_generales', { ...protocolo.datos_generales, [campo]: e.target.checked })}
                          disabled={isFinalizado}
                          className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
                </SectionPanel>
              )}

              {section.key === 'firmas' && (
                <SectionPanel title="Firmas" subtitle="Responsables y aprobaciones del protocolo.">
                <div className="space-y-4">
                  <div className="rounded-xl border border-blue-200/70 bg-blue-50/70 px-4 py-3 dark:border-blue-500/20 dark:bg-blue-950/20">
                    <p className="text-xs font-bold text-blue-800 dark:text-blue-300">Las firmas se guardan al instante por responsable. Usa mouse, dedo o imagen.</p>
                    <p className="mt-1 text-[11px] font-semibold text-blue-700/70 dark:text-blue-300/70">No ocupan autoguardado del formulario y quedan asociadas al rol indicado.</p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
                    {(aprobaciones.length ? aprobaciones : DEFAULT_FIRMAS(user, today)).map((f, idx) => (
                      <div key={f.rol} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-950/70">
                        <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5 dark:border-slate-850">
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{f.rol}</p>
                            <p className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-black ${f.firma_url ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}>{f.firma_url ? 'Firmado' : 'Pendiente'}</p>
                          </div>
                          <PenTool size={17} className="shrink-0 text-slate-400" />
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                          <Field label="Nombre"><TextInput value={f.nombre || ''} onChange={(e) => { if (!aprobaciones.length) setAprobaciones(DEFAULT_FIRMAS(user, today)); updateFirma(idx, 'nombre', e.target.value); }} disabled={isFinalizado} className="text-xs" /></Field>
                          <Field label="Fecha"><TextInput type="date" value={f.fecha || ''} onChange={(e) => { if (!aprobaciones.length) setAprobaciones(DEFAULT_FIRMAS(user, today)); updateFirma(idx, 'fecha', e.target.value); }} disabled={isFinalizado} className="text-xs normal-case" /></Field>
                        </div>

                        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-900/40">
                          <SignaturePad
                            compact
                            label={f.rol}
                            value={f.firma_url}
                            disabled={isFinalizado}
                            saving={firmandoRol === f.rol}
                            onSave={(dataUrl) => {
                              if (!aprobaciones.length) setAprobaciones(DEFAULT_FIRMAS(user, today));
                              handleGuardarFirma(idx, f, dataUrl);
                            }}
                            onDelete={() => {
                              if (!aprobaciones.length) setAprobaciones(DEFAULT_FIRMAS(user, today));
                              handleBorrarFirma(idx, f);
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                </SectionPanel>
              )}

              {section.key === 'aprobacion' && (
                <SectionPanel title="Revisión, PDF y correo" subtitle="Generación del documento corporativo y trazabilidad de envíos.">
                <div className="space-y-4">
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-900/30 dark:text-slate-400">
                    Este protocolo persiste en Supabase (tablas <code className="font-mono">protocolos_preservacion</code> y relacionadas). Al finalizar se registra también en el historial de ejecuciones del material.
                  </div>

                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/30">
                      <Field label="PDF corporativo" hint="Se descarga automáticamente al generarse; también queda guardado acá como nueva versión.">
                        <div className="space-y-2">
                          <Button type="button" variant="secondary" size="sm" icon={FileDown} onClick={handleGenerarPdf}>
                            {pdfs.length ? 'Regenerar PDF (nueva versión)' : 'Generar PDF'}
                          </Button>
                          {pdfs.length > 0 && (
                            <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable]">
                              {pdfs.map((p) => (
                                <li key={p.id} className="flex flex-col gap-1 text-xs rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950 sm:flex-row sm:items-center sm:justify-between">
                                  <span className="font-semibold text-slate-700 dark:text-slate-300">Versión {p.version} — {new Date(p.created_at).toLocaleString('es-CL')}</span>
                                  <div className="flex shrink-0 items-center gap-3">
                                    {p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="text-blue-600 dark:text-blue-400 font-bold">Ver / Descargar</a> : <span className="text-slate-400">Sin URL</span>}
                                    {puedeEliminarPdf && (
                                      <button type="button" onClick={() => setPdfAEliminar(p.id)} className="text-slate-400 transition-colors hover:text-rose-600" aria-label={`Eliminar versión ${p.version}`}>
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </Field>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/30">
                      <Field label="Enviar por correo" hint={correoHistorial.configurado ? undefined : 'Proveedor de correo no configurado — el envío quedará pendiente hasta configurar GMAIL_USER / GMAIL_APP_PASSWORD.'}>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <TextInput value={correoTo} onChange={(e) => setCorreoTo(e.target.value)} placeholder="correo1@noatum.com, correo2@noatum.com…" className="normal-case" />
                          <Button type="button" variant="secondary" size="sm" icon={Mail} onClick={handleEnviarCorreo} loading={correoEnviando} className="min-h-[40px] sm:w-28">Enviar</Button>
                        </div>
                        {(correoHistorial.historial?.length > 0) && (
                          <ul className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable]">
                            {correoHistorial.historial.map((h) => (
                              <li key={h.id} className="flex flex-col gap-1 text-xs rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950 sm:flex-row sm:items-center sm:justify-between">
                                <span className="text-slate-600 dark:text-slate-400">{(h.destinatarios || []).join(', ')} - {new Date(h.created_at).toLocaleString('es-CL')}{h.mensaje_proveedor ? ` - ${h.mensaje_proveedor}` : ''}</span>
                                <div className="flex shrink-0 items-center gap-3">
                                  <span className={`font-bold ${h.estado === 'ENVIADO' ? 'text-emerald-600' : h.estado === 'ERROR' ? 'text-rose-600' : 'text-amber-600'}`}>{h.estado}</span>
                                  {puedeEliminarCorreo && (
                                    <button type="button" onClick={() => setCorreoHistorialAEliminar(h.id)} className="text-slate-400 transition-colors hover:text-rose-600" aria-label="Eliminar entrada del historial de correo">
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </Field>
                    </div>
                  </div>
                </div>
                </SectionPanel>
              )}

              <div className="sticky bottom-3 z-[9] mt-4 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-[#0b1220]/95">
                {/* Escritorio: 2 clústeres — navegación a la izquierda, acciones agrupadas
                    y pegadas a la derecha (estilo barra de herramientas, no 3 zonas
                    sueltas con espacios que se descuadran según el ancho de ventana). */}
                <div className="hidden sm:flex sm:items-center sm:justify-between sm:gap-4">
                  <div className="flex items-center gap-3">
                    <Button type="button" variant="ghost" size="sm" icon={ChevronLeft} disabled={sectionIdx === 0} onClick={() => setSectionIdx((i) => Math.max(0, i - 1))}>Anterior</Button>
                    <div className="flex flex-col leading-tight">
                      <span className="text-xs font-bold text-slate-450 font-mono whitespace-nowrap">Página {sectionIdx + 1} de {SECTIONS.length}</span>
                      <SaveStatusIndicator status={saveStatus} />
                      {!isFinalizado && <RealtimeStatusIndicator status={realtimeStatus} />}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button type="button" variant="ghost" size="sm" icon={LogOut} disabled={finalizando} onClick={handleSalir}>Salir</Button>
                    {!isFinalizado && (
                      <>
                        <span className="h-6 w-px shrink-0 bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
                        <Button type="button" variant="secondary" size="sm" icon={Save} loading={saveStatus === 'saving'} disabled={finalizando} onClick={handleGuardar}>Guardar</Button>
                      </>
                    )}
                    {sectionIdx < SECTIONS.length - 1 ? (
                      <Button type="button" variant="primary" size="sm" iconRight={ChevronRight} disabled={finalizando} onClick={() => setSectionIdx((i) => Math.min(SECTIONS.length - 1, i + 1))}>Siguiente</Button>
                    ) : !isFinalizado ? (
                      <Button type="button" variant="confirm" size="sm" icon={BadgeCheck} loading={finalizando} onClick={handleFinalizar}>Finalizar protocolo</Button>
                    ) : null}
                  </div>
                </div>

                {/* Mobile: 2 filas de 3 columnas parejas, nunca 5 botones amontonados. */}
                <div className="flex flex-col gap-2 sm:hidden">
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="ghost" size="sm" className="min-h-[44px] flex-1 whitespace-nowrap px-2" icon={ChevronLeft} disabled={sectionIdx === 0} onClick={() => setSectionIdx((i) => Math.max(0, i - 1))}>Anterior</Button>
                    <div className="flex shrink-0 flex-col items-center px-1">
                      <span className="text-[10px] font-bold text-slate-450 font-mono whitespace-nowrap">Pág. {sectionIdx + 1}/{SECTIONS.length}</span>
                      <SaveStatusIndicator status={saveStatus} />
                      {!isFinalizado && <RealtimeStatusIndicator status={realtimeStatus} />}
                    </div>
                    {sectionIdx < SECTIONS.length - 1 ? (
                      <Button type="button" variant="primary" size="sm" className="min-h-[44px] flex-1 whitespace-nowrap px-2" iconRight={ChevronRight} disabled={finalizando} onClick={() => setSectionIdx((i) => Math.min(SECTIONS.length - 1, i + 1))}>Siguiente</Button>
                    ) : !isFinalizado ? (
                      <Button type="button" variant="confirm" size="sm" className="min-h-[44px] flex-1 whitespace-nowrap px-2" icon={BadgeCheck} loading={finalizando} onClick={handleFinalizar}>Finalizar</Button>
                    ) : (
                      <div className="flex-1" />
                    )}
                  </div>
                  {!isFinalizado && (
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="ghost" size="sm" className="min-h-[44px] flex-1 whitespace-nowrap px-2" icon={LogOut} disabled={finalizando} onClick={handleSalir}>Salir</Button>
                      <Button type="button" variant="secondary" size="sm" className="min-h-[44px] flex-1 whitespace-nowrap px-2" icon={Save} loading={saveStatus === 'saving'} disabled={finalizando} onClick={handleGuardar}>Guardar</Button>
                    </div>
                  )}
                  {isFinalizado && (
                    <Button type="button" variant="ghost" size="sm" className="min-h-[44px] w-full whitespace-nowrap" icon={LogOut} onClick={handleSalir}>Salir</Button>
                  )}
                </div>
              </div>
            </div>
          </div>
          <DiscardChangesDialog
            open={confirmandoSalir}
            onConfirm={() => { setConfirmandoSalir(false); onClose(); }}
            onCancel={() => setConfirmandoSalir(false)}
          />

          <ConfirmDialog
            open={!!evidenciaAEliminar}
            tone="danger"
            title="Eliminar evidencia"
            description="Esta acción no se puede deshacer. La foto se eliminará del protocolo de forma permanente."
            confirmLabel="Eliminar evidencia"
            loadingLabel="Eliminando…"
            loading={eliminandoEvidencia}
            onConfirm={confirmarDeleteEvidencia}
            onCancel={() => setEvidenciaAEliminar(null)}
          />

          <ConfirmDialog
            open={!!pdfAEliminar}
            tone="danger"
            title="Eliminar versión de PDF"
            description={pdfs.find((p) => p.id === pdfAEliminar)?.persisted === false ? 'Este PDF no quedó guardado como versión histórica. Se quitará solo de esta lista.' : 'Esta acción no se puede deshacer. El archivo se eliminará de forma permanente y ya no aparecerá en la lista de versiones.'}
            confirmLabel="Eliminar versión"
            loadingLabel="Eliminando…"
            loading={eliminandoPdf}
            onConfirm={confirmarDeletePdf}
            onCancel={() => setPdfAEliminar(null)}
          />

          <ConfirmDialog
            open={!!correoHistorialAEliminar}
            tone="danger"
            title="Eliminar del historial de correo"
            description="Esta acción no se puede deshacer. Solo se elimina el registro del historial — no afecta el correo ya enviado."
            confirmLabel="Eliminar entrada"
            loadingLabel="Eliminando…"
            loading={eliminandoCorreoHistorial}
            onConfirm={confirmarDeleteCorreoHistorial}
            onCancel={() => setCorreoHistorialAEliminar(null)}
          />

          <ConfirmDialog
            open={!!calibracionVencidaConfirm}
            tone="warning"
            title="Instrumento con calibración vencida"
            description={`${calibracionVencidaConfirm} Como Administrador puedes autorizar el cierre de todas formas — quedará registrado en el historial del protocolo.`}
            confirmLabel="Autorizar y finalizar"
            confirmIcon={AlertTriangle}
            loadingLabel="Finalizando…"
            loading={finalizando}
            onConfirm={() => finalizarProtocolo({ forzarCalibracionVencida: true })}
            onCancel={() => setCalibracionVencidaConfirm(null)}
          />

          {numeroEditando && (
            <Modal open={numeroEditando} onClose={numeroGuardando ? () => {} : () => setNumeroEditando(false)} title="Editar número de protocolo" size="sm">
              <div className="space-y-4">
                <Field label="Nuevo número" required error={numeroErrores.numero}>
                  <TextInput
                    value={numeroForm.numero}
                    onChange={(e) => setNumeroForm((f) => ({ ...f, numero: e.target.value }))}
                    placeholder={protocolo.numero_protocolo}
                  />
                </Field>
                <Field label="Motivo del cambio" required error={numeroErrores.motivo}>
                  <TextInput
                    value={numeroForm.motivo}
                    onChange={(e) => setNumeroForm((f) => ({ ...f, motivo: e.target.value }))}
                    placeholder="Ej. error de tipeo en el número original"
                  />
                </Field>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setNumeroEditando(false)} disabled={numeroGuardando}>Cancelar</Button>
                  <Button type="button" variant="primary" size="sm" loading={numeroGuardando} onClick={handleEditarNumero}>
                    {numeroGuardando ? 'Guardando…' : 'Guardar número'}
                  </Button>
                </div>
              </div>
            </Modal>
          )}
        </div>
      )}
    </Modal>
  );
}

function reabirActive(v) { return v !== null; }

function SaveStatusIndicator({ status }) {
  if (status === 'idle') return null;
  if (status === 'saving') return <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-450"><Loader2 size={11} className="animate-spin" /> Guardando…</span>;
  if (status === 'saved') return <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"><CheckCircle2 size={11} /> Guardado</span>;
  return <span className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400"><AlertTriangle size={11} /> Error al guardar</span>;
}

// Mismos 3 estados que el indicador global del Header (Conectado /
// Reconectando / Sin conexión), pero acotado a este protocolo.
function RealtimeStatusIndicator({ status }) {
  if (status === 'connected') return <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> En vivo</span>;
  if (status === 'connecting' || status === 'reconnecting') return <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400"><span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" /> Reconectando</span>;
  return <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-450"><span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Sin conexión</span>;
}
