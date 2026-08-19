import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FileText, File, Loader2, ClipboardCheck, X, ChevronLeft, ChevronRight, ZoomIn, Plus, Trash2,
  Hash, Truck, Tag, Building2, MapPin, CalendarCheck, CalendarClock, ClipboardList, Package,
  MessageSquare, CheckCircle2, AlertCircle, Camera, ScanLine,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import EvidenceManager from './EvidenceManager';
import { guiasDespachoService } from '@/lib/services/guiasDespachoService';
import { useGuiasRealtime } from '@/lib/hooks/useGuiasRealtime';
import { formatDisplay } from '@/lib/helpers';
import LiveLocationBadge from '@/components/business/LiveLocationBadge';
import { hasAdminAccess } from '@/lib/permissions';

// Campo editable de "Datos de la guía" — no controlado a propósito
// (defaultValue + onBlur): guarda solo al salir del campo, no en cada
// tecla, para no disparar un PUT por letra escrita.
function DatoField({ label, defaultValue, onSave, placeholder, type = 'text', textarea = false, icon: Icon, highlight = false }) {
  const commonProps = {
    defaultValue: defaultValue || '',
    onBlur: (e) => onSave(e.target.value),
    placeholder,
    className: `w-full rounded-lg border px-2.5 py-1.5 text-xs transition-colors outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-500/20 ${
      highlight
        ? 'border-amber-300 dark:border-amber-600/60 bg-amber-50/70 dark:bg-amber-500/5'
        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950'
    }`,
  };
  return (
    <label className="block space-y-1">
      <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-450">
        {Icon && <Icon size={11} className="shrink-0" />}
        {label}
      </span>
      {textarea ? <textarea rows={2} {...commonProps} /> : <input type={type} {...commonProps} />}
    </label>
  );
}

function DatoDisplay({ label, value, icon: Icon }) {
  return (
    <div>
      <p className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-450">
        {Icon && <Icon size={11} className="shrink-0" />}
        {label}
      </p>
      <p className={value ? 'font-semibold text-slate-700 dark:text-slate-300' : 'font-medium italic text-slate-400 dark:text-slate-600'}>{value || 'Sin dato'}</p>
    </div>
  );
}

function normalizaPatente(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// "La cámara no miente": lee la patente/identificación del camión desde
// una foto (visión, ver /api/ia/leer-patente) y la compara contra lo que
// ya está tipeado en el campo Camión — para atajar un error de tipeo
// ANTES de que quede guardado, no seis meses después. El mismo tipo de
// dato sucio ("CHOCO-KF-BK:60-/" y similares) que costó una sesión
// entera desenredar a mano en el histórico de Camiones por Turno.
function PatenteScanner({ valorActual, onUsarValor, showToast }) {
  const inputRef = useRef(null);
  const [estado, setEstado] = useState('idle'); // idle | cargando | listo
  const [resultado, setResultado] = useState(null);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite volver a elegir el mismo archivo después
    if (!file) return;
    setEstado('cargando');
    setResultado(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/ia/leer-patente', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo leer la foto.');
      setResultado(data);
      setEstado('listo');
    } catch (err) {
      setEstado('idle');
      showToast?.(err.message, 'error');
    }
  };

  const coincide = resultado?.legible && normalizaPatente(resultado.patente) === normalizaPatente(valorActual);

  return (
    <div className="sm:col-span-2 space-y-2">
      <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={estado === 'cargando'}
        className="inline-flex items-center gap-1.5 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/60 dark:hover:bg-blue-500/5 cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-60"
      >
        {estado === 'cargando' ? <Loader2 size={13} className="animate-spin" /> : <ScanLine size={13} />}
        {estado === 'cargando' ? 'Leyendo la foto…' : 'Leer patente de una foto'}
      </button>

      {estado === 'listo' && resultado && (
        !resultado.legible ? (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
            <AlertCircle size={13} /> No se pudo leer una patente clara en esa foto — probá con más luz o más cerca.
          </p>
        ) : coincide ? (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 size={13} /> Coincide con la foto: {resultado.patente}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-600/60 bg-amber-50/70 dark:bg-amber-500/5 px-2.5 py-2 text-xs">
            <AlertCircle size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="text-slate-700 dark:text-slate-300">
              La foto dice <b className="font-mono">{resultado.patente}</b>
              {valorActual ? <> pero acá hay <b className="font-mono">{valorActual}</b></> : ' y el campo está vacío'}.
            </span>
            <button
              type="button"
              onClick={() => { onUsarValor(resultado.patente); setEstado('idle'); setResultado(null); }}
              className="ml-auto shrink-0 rounded-md bg-amber-500 px-2 py-1 text-[11px] font-bold text-white hover:bg-amber-600 cursor-pointer"
            >
              Usar {resultado.patente}
            </button>
          </div>
        )
      )}
    </div>
  );
}

// Chip de avance para "Datos de la guía" — no bloquea nada, solo hace
// visible de un vistazo cuántos campos faltan (empuja a completarlos sin
// forzar, mismo espíritu que el resto de la app: nada de alerts duros).
function ProgressChip({ completados, total }) {
  const listo = completados === total;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
        listo
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
          : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
      }`}
    >
      {listo ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
      {completados}/{total}
    </span>
  );
}

// Miniatura del archivo de la guía/packing list — si es una imagen se ve
// la foto real; un PDF no se puede miniaturizar sin librerías nuevas, así
// que muestra un ícono genérico. Clickear abre el visor a pantalla
// completa (mismo estilo que la evidencia fotográfica, ver
// EvidenceManager.jsx) cuando es imagen; un PDF se abre en pestaña nueva
// porque el visor no sabe renderizarlo.
function FileThumb({ label, url, mimeType, onOpen }) {
  const isImage = (mimeType || '').startsWith('image/');
  return (
    <button
      type="button"
      onClick={() => (isImage ? onOpen() : window.open(url, '_blank', 'noopener,noreferrer'))}
      className="group/thumb relative flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 cursor-zoom-in"
      title={label}
    >
      {isImage ? (
        <>
          <img src={url} alt={label} className="h-full w-full object-cover transition-transform group-hover/thumb:scale-105" />
          <span className="absolute inset-0 flex items-center justify-center bg-slate-950/0 group-hover/thumb:bg-slate-950/25 transition-colors">
            <ZoomIn size={16} className="text-white opacity-0 group-hover/thumb:opacity-100 transition-opacity drop-shadow" />
          </span>
        </>
      ) : (
        <File size={22} className="text-slate-450" />
      )}
      <span className="absolute bottom-0 inset-x-0 truncate bg-slate-900/70 px-1 py-0.5 text-[9px] font-bold text-white">{label}</span>
    </button>
  );
}

// Visor a pantalla completa de los archivos de la guía (estilo Google
// Fotos, mismo patrón que EvidenceLightbox en EvidenceManager.jsx) —
// solo lista las imágenes (un PDF ya se abrió en pestaña nueva antes de
// llegar acá).
function FileLightbox({ files, index, onClose, onPrev, onNext }) {
  const file = files[index];
  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-950/95 animate-fade-in" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between px-4 py-3 pt-safe text-white shrink-0">
        <span className="text-sm font-bold">{file.label}</span>
        <button type="button" onClick={onClose} className="p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer" title="Cerrar">
          <X size={18} />
        </button>
      </div>
      <div className="relative flex-1 flex items-center justify-center px-2 pb-safe overflow-hidden">
        {files.length > 1 && (
          <button type="button" onClick={onPrev} className="absolute left-1 sm:left-4 top-1/2 -translate-y-1/2 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer" title="Anterior">
            <ChevronLeft size={22} />
          </button>
        )}
        <img src={file.url} alt={file.label} className="max-h-full max-w-full object-contain select-none" />
        {files.length > 1 && (
          <button type="button" onClick={onNext} className="absolute right-1 sm:right-4 top-1/2 -translate-y-1/2 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer" title="Siguiente">
            <ChevronRight size={22} />
          </button>
        )}
      </div>
    </div>
  );
}

// Pantalla dedicada de chequeo: datos de la guía, detalles del material,
// evidencia fotográfica (mismo componente Google-Photos que
// Materiales/Preservación) y el cierre del chequeo.
export default function ChequeoGuiaModal({ guiaId, user, showToast, onClose, onChanged }) {
  const [guia, setGuia] = useState(null);
  const [loading, setLoading] = useState(true);
  const [finalizarOpen, setFinalizarOpen] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(null);

  const cargar = useCallback(async () => {
    try {
      const data = await guiasDespachoService.obtener(guiaId);
      setGuia(data);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [guiaId, showToast]);

  useEffect(() => { cargar(); }, [cargar]);
  useGuiasRealtime({ enabled: !!guiaId, onChange: cargar });

  const nombre = user?.name || user?.username;
  const isAdmin = hasAdminAccess(user?.role);
  const puedeEditar = !!guia && guia.estado !== 'FINALIZADO' && (isAdmin || guia.tomada_por === nombre);

  const archivos = guia ? [
    guia.archivoUrl && { label: guia.nombre_archivo, url: guia.archivoUrl, mimeType: guia.mime_type },
    guia.packingListUrl && { label: guia.pl_nombre_archivo || 'Packing list', url: guia.packingListUrl, mimeType: guia.pl_mime_type },
  ].filter(Boolean) : [];
  const imagenes = archivos.filter((a) => (a.mimeType || '').startsWith('image/'));

  const CAMPOS_DATOS_GUIA = guia ? [guia.numero_guia, guia.camion, guia.oc, guia.numero_parte, guia.proveedor, guia.ubicacion, guia.fecha_recibido, guia.fecha_chequeo] : [];
  const datosCompletados = CAMPOS_DATOS_GUIA.filter(Boolean).length;

  const handleUpdateDato = async (campo, valor) => {
    try {
      await guiasDespachoService.actualizarDatos(guiaId, { [campo]: valor });
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleAgregarNumero = async () => {
    try {
      await guiasDespachoService.agregarNumero(guiaId);
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleActualizarNumero = async (numeroId, campo, valor) => {
    try {
      await guiasDespachoService.actualizarNumero(guiaId, numeroId, { [campo]: valor });
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleEliminarNumero = async (numeroId) => {
    try {
      await guiasDespachoService.eliminarNumero(guiaId, numeroId);
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleAgregarMaterial = async () => {
    try {
      await guiasDespachoService.agregarMaterial(guiaId);
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleActualizarMaterial = async (materialId, campo, valor) => {
    try {
      await guiasDespachoService.actualizarMaterial(guiaId, materialId, { [campo]: valor });
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleEliminarMaterial = async (materialId) => {
    try {
      await guiasDespachoService.eliminarMaterial(guiaId, materialId);
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const confirmFinalizar = async () => {
    if (finalizando) return;
    setFinalizando(true);
    try {
      const actualizada = await guiasDespachoService.finalizar(guiaId);
      // Mismo chequeo que al tomar: el servidor resuelve el usuario por la
      // cookie de sesión, no por lo que esta pestaña tenga en pantalla.
      if (actualizada.finalizada_por && actualizada.finalizada_por !== nombre) {
        showToast?.(`Ojo: este chequeo quedó finalizado como "${actualizada.finalizada_por}", no como "${nombre}". Si no fuiste tú, cierra sesión y vuelve a entrar con tu cuenta.`, 'error');
      } else {
        showToast?.('Chequeo finalizado.');
      }
      setFinalizarOpen(false);
      await cargar();
      onChanged?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setFinalizando(false);
    }
  };

  const openImage = (file) => {
    const idx = imagenes.findIndex((i) => i.url === file.url);
    setViewerIndex(idx >= 0 ? idx : 0);
  };

  return (
    <Modal open onClose={onClose} size="xl" title={guia ? `Chequeo · ${guia.codigo}` : 'Chequeo de guía'} subtitle={guia ? `Guía N° ${guia.numero_guia || '—'} · Camión ${guia.camion || '—'}` : ''}>
      {loading || !guia ? (
        <div className="flex justify-center py-16"><Loader2 className="animate-spin text-blue-500" size={28} /></div>
      ) : (
        <div className="space-y-6 font-sans">
          <LiveLocationBadge showToast={showToast} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Columna izquierda: archivos + datos de la guía */}
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-50 to-slate-100/60 dark:from-slate-900/60 dark:to-slate-900/30 p-3.5">
                <div className="flex gap-2 shrink-0">
                  {archivos.length > 0 ? (
                    archivos.map((a) => (
                      <FileThumb key={a.url} label={a.label} url={a.url} mimeType={a.mimeType} onOpen={() => openImage(a)} />
                    ))
                  ) : (
                    <div className="grid h-20 w-20 place-items-center rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-450"><FileText size={22} /></div>
                  )}
                </div>
                <div className="min-w-0 pt-1">
                  <p className={`truncate text-sm font-bold ${guia.numero_guia || guia.camion ? 'text-slate-800 dark:text-slate-200' : 'text-amber-600 dark:text-amber-400'}`}>
                    {guia.numero_guia || guia.camion ? `Guía N° ${guia.numero_guia || '—'} · Camión ${guia.camion || '—'}` : 'Datos sin completar todavía'}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-450">Subida por {guia.subido_por}{guia.tomada_por ? ` · Tomada por ${guia.tomada_por}` : ''}</p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-450">
                    <ClipboardList size={13} /> Datos de la guía
                  </p>
                  {puedeEditar && <ProgressChip completados={datosCompletados} total={CAMPOS_DATOS_GUIA.length} />}
                </div>
                {puedeEditar ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 p-3.5">
                    <DatoField icon={Hash} highlight={!guia.numero_guia} label="N° de guía" defaultValue={guia.numero_guia} onSave={(v) => handleUpdateDato('numeroGuia', v)} placeholder="Ej. 45876" />
                    <DatoField icon={Truck} highlight={!guia.camion} label="Camión" defaultValue={guia.camion} onSave={(v) => handleUpdateDato('camion', v)} placeholder="Patente o identificación" />
                    <PatenteScanner valorActual={guia.camion} onUsarValor={(v) => handleUpdateDato('camion', v)} showToast={showToast} />
                    <DatoField icon={FileText} label="OC" defaultValue={guia.oc} onSave={(v) => handleUpdateDato('oc', v)} placeholder="Opcional" />
                    <DatoField icon={Tag} label="N° de parte / TAG" defaultValue={guia.numero_parte} onSave={(v) => handleUpdateDato('numeroParte', v)} placeholder="Opcional" />
                    <DatoField icon={Building2} label="Proveedor" defaultValue={guia.proveedor} onSave={(v) => handleUpdateDato('proveedor', v)} placeholder="Opcional" />
                    <DatoField icon={MapPin} label="Ubicación" defaultValue={guia.ubicacion} onSave={(v) => handleUpdateDato('ubicacion', v)} placeholder="Ej. Bodega A" />
                    <DatoField icon={CalendarCheck} label="Fecha de recibido" type="date" defaultValue={guia.fecha_recibido} onSave={(v) => handleUpdateDato('fechaRecibido', v)} />
                    <DatoField icon={CalendarClock} label="Fecha de chequeo" type="date" defaultValue={guia.fecha_chequeo} onSave={(v) => handleUpdateDato('fechaChequeo', v)} />

                    {guia.numerosExtra?.map((n) => (
                      <div key={n.id} className="sm:col-span-2 flex items-end gap-2 rounded-lg border border-dashed border-slate-250 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40 p-2">
                        <div className="flex-1"><DatoField icon={Hash} label="N° de guía adicional" defaultValue={n.numero_guia} onSave={(v) => handleActualizarNumero(n.id, 'numeroGuia', v)} placeholder="Ej. 45877" /></div>
                        <div className="flex-1"><DatoField icon={Truck} label="Camión" defaultValue={n.camion} onSave={(v) => handleActualizarNumero(n.id, 'camion', v)} placeholder="Patente" /></div>
                        <button type="button" onClick={() => handleEliminarNumero(n.id)} className="mb-1.5 p-1.5 rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer shrink-0" title="Quitar">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={handleAgregarNumero}
                      className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/60 dark:hover:bg-blue-500/5 cursor-pointer transition-colors"
                    >
                      <Plus size={13} /> Agregar otra guía/camión
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 p-3.5 text-xs">
                    <DatoDisplay icon={Hash} label="N° de guía" value={guia.numero_guia} />
                    <DatoDisplay icon={Truck} label="Camión" value={guia.camion} />
                    <DatoDisplay icon={FileText} label="OC" value={guia.oc} />
                    <DatoDisplay icon={Tag} label="N° de parte / TAG" value={guia.numero_parte} />
                    <DatoDisplay icon={Building2} label="Proveedor" value={guia.proveedor} />
                    <DatoDisplay icon={MapPin} label="Ubicación" value={guia.ubicacion} />
                    <DatoDisplay icon={CalendarCheck} label="Fecha de recibido" value={formatDisplay(guia.fecha_recibido)} />
                    <DatoDisplay icon={CalendarClock} label="Fecha de chequeo" value={formatDisplay(guia.fecha_chequeo)} />
                    {guia.numerosExtra?.map((n) => (
                      <div key={n.id} className="sm:col-span-2 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-dashed border-slate-250 dark:border-slate-700 p-2">
                        <DatoDisplay icon={Hash} label="N° de guía adicional" value={n.numero_guia} />
                        <DatoDisplay icon={Truck} label="Camión" value={n.camion} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Columna derecha: detalles de materiales */}
            <div className="space-y-4">
              <div className="space-y-3">
                <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-450">
                  <Package size={13} /> Detalles de materiales
                </p>
                {puedeEditar ? (
                  <div className="space-y-3 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 p-3.5">
                    <DatoField icon={Package} label="Descripción del material" defaultValue={guia.descripcion} onSave={(v) => handleUpdateDato('descripcion', v)} placeholder="Descripción del material presente o identificación" />
                    <DatoField icon={MessageSquare} label="Observaciones" textarea defaultValue={guia.observaciones} onSave={(v) => handleUpdateDato('observaciones', v)} placeholder="Opcional" />

                    {guia.materialesExtra?.map((m) => (
                      <div key={m.id} className="flex items-start gap-2 rounded-lg border border-dashed border-slate-250 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40 p-2">
                        <div className="flex-1 space-y-2">
                          <DatoField icon={Package} label="Descripción del material adicional" defaultValue={m.descripcion} onSave={(v) => handleActualizarMaterial(m.id, 'descripcion', v)} placeholder="Ej. 20 pernos 3/4" />
                          <DatoField icon={MessageSquare} label="Observaciones" textarea defaultValue={m.observaciones} onSave={(v) => handleActualizarMaterial(m.id, 'observaciones', v)} placeholder="Opcional" />
                        </div>
                        <button type="button" onClick={() => handleEliminarMaterial(m.id)} className="mt-1.5 p-1.5 rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer shrink-0" title="Quitar">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={handleAgregarMaterial}
                      className="w-full inline-flex items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/60 dark:hover:bg-blue-500/5 cursor-pointer transition-colors"
                    >
                      <Plus size={13} /> Agregar otro material
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 p-3.5 text-xs">
                    <DatoDisplay icon={Package} label="Descripción del material" value={guia.descripcion} />
                    <DatoDisplay icon={MessageSquare} label="Observaciones" value={guia.observaciones} />
                    {guia.materialesExtra?.map((m) => (
                      <div key={m.id} className="space-y-1 rounded-lg border border-dashed border-slate-250 dark:border-slate-700 p-2">
                        <DatoDisplay icon={Package} label="Descripción del material adicional" value={m.descripcion} />
                        <DatoDisplay icon={MessageSquare} label="Observaciones" value={m.observaciones} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-450">
                  <Camera size={13} /> Evidencia fotográfica
                </p>
                <EvidenceManager tipo="guia" recordId={guiaId} user={user} showToast={showToast} onUpdate={cargar} />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t-2 border-slate-200 dark:border-slate-800 pt-4">
            <Button type="button" variant="secondary" onClick={onClose}>Cerrar</Button>
            {puedeEditar && (
              <Button type="button" variant="confirm" icon={ClipboardCheck} onClick={() => setFinalizarOpen(true)}>
                Finalizar chequeo
              </Button>
            )}
          </div>
        </div>
      )}

      {viewerIndex !== null && imagenes[viewerIndex] && (
        <FileLightbox
          files={imagenes}
          index={viewerIndex}
          onClose={() => setViewerIndex(null)}
          onPrev={() => setViewerIndex((i) => (i - 1 + imagenes.length) % imagenes.length)}
          onNext={() => setViewerIndex((i) => (i + 1) % imagenes.length)}
        />
      )}

      <ConfirmDialog
        open={finalizarOpen}
        tone="warning"
        title="Finalizar chequeo"
        description="Una vez finalizado, este chequeo queda cerrado y no se puede seguir editando. ¿Confirmás que terminaste de revisar todos los materiales?"
        confirmLabel="Finalizar chequeo"
        loadingLabel="Finalizando…"
        loading={finalizando}
        onConfirm={confirmFinalizar}
        onCancel={() => setFinalizarOpen(false)}
      />
    </Modal>
  );
}
