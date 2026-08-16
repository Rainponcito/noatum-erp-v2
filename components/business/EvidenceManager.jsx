import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Camera, Images, Trash2, Loader2, X, ChevronLeft, ChevronRight, ZoomIn, CloudOff } from 'lucide-react';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { EVIDENCE_DELETE_ROLES, EVIDENCE_UPLOAD_ROLES, ROLES } from '@/lib/permissions';
import { useOffline } from '@/lib/context/OfflineContext';

function compressImage(file, maxDim = 1000, quality = 0.62) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('No se pudo decodificar la imagen'));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Tareas 'foto' encoladas para este tipo/recordId puntual (ver
// lib/hooks/useOfflineSync.js) — se usa tanto para hidratar miniaturas
// pendientes al montar (si quedaron encoladas de una sesión offline
// anterior) como para detectar cuándo una ya se sincronizó.
function fotoTasksFor(syncQueue, tipo, recordId) {
  return (syncQueue || []).filter(
    (t) => t.type === 'foto' && t.payload?.tipo === tipo && String(t.payload?.recordId) === String(recordId)
  );
}

export default function EvidenceManager({ tipo, recordId, user, onUpdate, showToast }) {
  const { online, syncQueue, handleOfflineSave, cancelQueuedTask } = useOffline();
  const [photos, setPhotos] = useState([]);
  const [pendingPhotos, setPendingPhotos] = useState(() =>
    fotoTasksFor(syncQueue, tipo, recordId).map((t) => ({ id: t.payload.clientId || t.tempId, src: t.payload.data, status: 'queued' }))
  );
  const [selectedPhotoIds, setSelectedPhotoIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  // "isAdmin" en nombre histórico, pero ya no significa solo el rol admin:
  // Preservación también tiene poder completo de borrado dentro de su
  // propia área (Centro de Preservación) — ver EVIDENCE_DELETE_ROLES.
  // Soporte tiene acceso absoluto (ver requireRole.js) y se agrega acá
  // aparte porque no está en ninguna de las dos listas.
  const isAdmin = user?.role === ROLES.SOPORTE || EVIDENCE_DELETE_ROLES.includes(user?.role);
  const canAdd = user?.role === ROLES.SOPORTE || EVIDENCE_UPLOAD_ROLES.includes(user?.role);

  const notify = (message, type = 'success') => {
    showToast?.(message, type);
  };

  const fetchPhotos = async () => {
    setLoading(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`/api/photos?tipo=${tipo}&recordId=${recordId}`, { signal: controller.signal });
      if (res.ok) {
        const data = await res.json();
        setPhotos(data);
      } else {
        setPhotos([]);
      }
    } catch (err) {
      console.error('Error fetching photos:', err);
      setPhotos([]);
    } finally {
      clearTimeout(timeout);
      setLoading(false);
    }
  };

  const prevQueuedIdsRef = useRef([]);
  useEffect(() => {
    fetchPhotos();
    setSelectedPhotoIds([]);
    const queued = fotoTasksFor(syncQueue, tipo, recordId).map((t) => ({ id: t.payload.clientId || t.tempId, src: t.payload.data, status: 'queued' }));
    setPendingPhotos(queued);
    prevQueuedIdsRef.current = queued.map((q) => q.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, recordId]);

  // Cuando la cola global de sincronización (ver useOfflineSync) termina
  // de subir una foto que quedó encolada offline, ya no aparece más acá
  // — se refresca la lista real y se limpia su miniatura pendiente.
  useEffect(() => {
    const queuedNow = fotoTasksFor(syncQueue, tipo, recordId).map((t) => t.payload.clientId || t.tempId);
    const desaparecidas = prevQueuedIdsRef.current.filter((id) => !queuedNow.includes(id));
    prevQueuedIdsRef.current = queuedNow;
    if (desaparecidas.length > 0) {
      setPendingPhotos((prev) => prev.filter((p) => !desaparecidas.includes(p.id)));
      fetchPhotos();
      if (onUpdate) onUpdate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncQueue, tipo, recordId]);

  // Borrado con confirmación propia de la app (nunca window.confirm):
  // `deleteTarget` es la foto individual pendiente de confirmar,
  // `bulkDeleteOpen` el diálogo del borrado múltiple, `deleting` bloquea
  // el doble clic y muestra el spinner mientras la request está en vuelo.
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = (photo) => {
    if (!isAdmin) return;
    setDeleteTarget(photo);
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/photos?id=${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setPhotos((prev) => prev.filter((p) => p.id !== deleteTarget.id));
        setSelectedPhotoIds((prev) => prev.filter((id) => id !== deleteTarget.id));
        setDeleteTarget(null);
        if (onUpdate) onUpdate();
      } else {
        const err = await res.json();
        notify(err.error || 'Error al eliminar la foto', 'error');
      }
    } catch (err) {
      console.error('Error deleting photo:', err);
      notify('No fue posible eliminar la foto. Revisa tu conexión e intenta nuevamente.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDelete = () => {
    if (!isAdmin || !selectedPhotoIds.length) return;
    setBulkDeleteOpen(true);
  };

  const confirmBulkDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setUploading(true);
    try {
      let succeededCount = 0;
      for (const id of selectedPhotoIds) {
        const res = await fetch(`/api/photos?id=${id}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          succeededCount++;
        }
      }
      setPhotos((prev) => prev.filter((p) => !selectedPhotoIds.includes(p.id)));
      setSelectedPhotoIds([]);
      setBulkDeleteOpen(false);
      if (onUpdate) onUpdate();
      notify(`Se eliminaron ${succeededCount} fotos correctamente.`);
    } catch (err) {
      console.error('Error deleting photos in bulk:', err);
      notify('No fue posible eliminar las fotos. Revisa tu conexión e intenta nuevamente.', 'error');
    } finally {
      setUploading(false);
      setDeleting(false);
    }
  };

  const queueOffline = (item) => {
    handleOfflineSave('foto', {
      tipo,
      recordId,
      data: item.src,
      usuario: user?.name || user?.username || 'sistema',
      clientId: item.id,
    });
    setPendingPhotos((prev) => prev.map((p) => (p.id === item.id ? { ...p, status: 'queued' } : p)));
  };

  const uploadOptimisticPhotos = async (items) => {
    if (!items.length) return;
    setUploading(true);

    // Sin conexión: ni siquiera se intenta el fetch — se encola directo,
    // igual que ya hacen Recepción/Despacho/Preservación (ver
    // useOfflineSync.js). La miniatura queda visible como "pendiente" y
    // se sube sola cuando vuelve la señal.
    if (!online) {
      items.forEach(queueOffline);
      setUploading(false);
      notify(
        items.length === 1
          ? 'Sin conexión: la foto quedó guardada en el dispositivo y se subirá sola cuando vuelva la señal.'
          : `Sin conexión: ${items.length} fotos quedaron guardadas en el dispositivo y se subirán solas.`,
      );
      return;
    }

    const queued = [];
    try {
      for (const item of items) {
        let res;
        try {
          res = await fetch('/api/photos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tipo,
              recordId,
              data: item.src,
              usuario: user?.name || user?.username || 'sistema',
            }),
          });
        } catch {
          // Fetch nunca llegó a responder (conexión inestable/caída justo
          // ahora): se encola en vez de perder la foto.
          queueOffline(item);
          queued.push(item.id);
          continue;
        }

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Error al guardar la foto');
        }
      }
      const subidasAhora = items.filter((item) => !queued.includes(item.id));
      setPendingPhotos((prev) => prev.filter((pending) => !subidasAhora.some((item) => item.id === pending.id)));
      if (subidasAhora.length > 0) {
        await fetchPhotos();
        if (onUpdate) onUpdate();
      }
      if (queued.length > 0) {
        notify(`${subidasAhora.length} imagen(es) guardada(s); ${queued.length} quedaron pendientes por falta de conexión.`);
      } else {
        notify(items.length === 1 ? 'Imagen guardada.' : `${items.length} imagenes guardadas.`);
      }
    } catch (err) {
      setPendingPhotos((prev) => prev.map((pending) => (
        items.some((item) => item.id === pending.id) && !queued.includes(pending.id) ? { ...pending, status: 'error' } : pending
      )));
      notify(err.message || 'Error al guardar las imagenes', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e) => {
    // Sacar el foco del input apenas se cierra la cámara/galería — si se
    // queda enfocado, el navegador (sobre todo en celular) desplaza la
    // pantalla entera para "mostrarlo", aunque esté oculto — se ve como
    // un salto brusco hacia abajo al volver de sacar/elegir la foto.
    e.target.blur();
    const files = Array.from(e.target.files || []);
    const input = e.target;
    if (!files.length) return;

    try {
      const optimistic = [];
      for (const file of files) {
        const comp = await compressImage(file);
        optimistic.push({ id: `${Date.now()}_${file.name}_${Math.random().toString(36).slice(2)}`, src: comp, status: 'uploading' });
      }
      setPendingPhotos((prev) => [...prev, ...optimistic]);
      uploadOptimisticPhotos(optimistic);
    } catch (err) {
      console.error('Error compressing photos:', err);
      notify('Error de compresión de imagen', 'error');
    } finally {
      input.value = '';
    }
  };

  const closeViewer = useCallback(() => setViewerIndex(null), []);
  const showPrev = useCallback(() => setViewerIndex((i) => (i === null ? null : (i - 1 + photos.length) % photos.length)), [photos.length]);
  const showNext = useCallback(() => setViewerIndex((i) => (i === null ? null : (i + 1) % photos.length)), [photos.length]);

  useEffect(() => {
    if (viewerIndex === null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') closeViewer();
      if (e.key === 'ArrowLeft') showPrev();
      if (e.key === 'ArrowRight') showNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerIndex, closeViewer, showPrev, showNext]);

  const handleSavePending = async () => {
    // Las que ya quedaron 'queued' (encoladas offline) no se reintentan acá
    // — ya las sube sola el sincronizador global apenas vuelva la conexión
    // (ver useOfflineSync.js); reintentarlas también desde acá las subiría
    // duplicadas.
    const retryables = pendingPhotos.filter((photo) => (typeof photo === 'string' ? true : photo.status !== 'queued'));
    if (!retryables.length) return;

    const items = retryables.map((photo, index) => typeof photo === 'string' ? { id: `legacy_pending_${index}`, src: photo } : photo);
    setPendingPhotos((prev) => prev.map((p) => {
      const match = items.find((item) => item.id === p.id);
      return match ? { ...p, status: 'uploading' } : p;
    }));
    await uploadOptimisticPhotos(items);
  };

  return (
    <div className="space-y-4">
      {/* Botones de acción masiva */}
      {isAdmin && photos.length > 0 && (
        <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900/60 border border-slate-205 dark:border-slate-800 px-3.5 py-2.5 rounded-xl animate-fade-in select-none gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <input 
              type="checkbox"
              checked={photos.length > 0 && photos.every(p => selectedPhotoIds.includes(p.id))}
              onChange={() => {
                const allIds = photos.map(p => p.id).filter(Boolean);
                const allSelected = allIds.every(id => selectedPhotoIds.includes(id));
                if (allSelected) {
                  setSelectedPhotoIds([]);
                } else {
                  setSelectedPhotoIds(allIds);
                }
              }}
              className="w-4 h-4 rounded border-slate-355 dark:border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
            />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 font-sans">
              {selectedPhotoIds.length > 0 
                ? `${selectedPhotoIds.length} seleccionada(s)`
                : "Seleccionar todas"}
            </span>
          </div>
          {selectedPhotoIds.length > 0 && (
            <Button 
              variant="danger" 
              size="sm" 
              onClick={handleBulkDelete}
              disabled={uploading}
              className="bg-rose-600 hover:bg-rose-700 text-white font-extrabold flex items-center gap-1.5"
            >
              <Trash2 size={13} />
              <span>Eliminar seleccionadas ({selectedPhotoIds.length})</span>
            </Button>
          )}
        </div>
      )}

      {!loading && photos.length > 0 && (
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-550 dark:text-slate-450">
          <Images size={13} />
          {photos.length} {photos.length === 1 ? 'evidencia' : 'evidencias'}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {loading && photos.length === 0 && pendingPhotos.length === 0 && (
            <div className="col-span-full flex min-h-[72px] items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-400 dark:border-slate-800 dark:bg-slate-950/50">
              <Loader2 size={14} className="animate-spin text-blue-500" /> Sincronizando evidencias...
            </div>
          )}
          {/* Photos from server */}
          {photos.map((photo, i) => {
            const src = typeof photo === 'string' ? photo : photo.ruta;
            const isSelected = selectedPhotoIds.includes(photo.id);
            return (
              <div
                key={photo.id || i}
                className={`relative group aspect-square rounded-2xl overflow-hidden border bg-slate-100 dark:bg-slate-900 shadow-premium-sm transition-all ${
                  isSelected ? 'border-blue-500 ring-2 ring-blue-500/50' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Checkbox selector para borrar varios (solo Admin) */}
                {isAdmin && photo.id && !photo.id.startsWith('legacy_') && (
                  <div className="absolute top-1.5 left-1.5 z-10 flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/80 p-1.5 rounded-lg border border-white/10">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {
                        setSelectedPhotoIds((prev) =>
                          prev.includes(photo.id)
                            ? prev.filter((id) => id !== photo.id)
                            : [...prev, photo.id]
                        );
                      }}
                      className="w-4 h-4 rounded border-slate-355 dark:border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setViewerIndex(i)}
                  className="group/img block w-full h-full cursor-zoom-in"
                  title="Ver en pantalla completa"
                >
                  <img src={src} alt={`Evidencia ${i + 1}`} className="w-full h-full object-cover transition-transform group-hover/img:scale-105" />
                  <span className="absolute inset-0 flex items-center justify-center bg-slate-950/0 group-hover/img:bg-slate-950/20 transition-colors">
                    <ZoomIn size={22} className="text-white opacity-0 group-hover/img:opacity-100 transition-opacity drop-shadow" />
                  </span>
                </button>

                {/* Delete button (only visible to admin for single delete if no bulk selection active) */}
                {isAdmin && photo.id && !photo.id.startsWith('legacy_') && selectedPhotoIds.length === 0 && (
                  <button
                    type="button"
                    onClick={() => handleDelete(photo)}
                    className="absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-red-600/90 text-white hover:bg-red-700 transition shadow-md cursor-pointer border border-white/10"
                    title="Eliminar evidencia permanentemente"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            );
          })}

          {/* Pending previews (local state, not uploaded yet) */}
          {pendingPhotos.map((pending, i) => {
            const src = typeof pending === 'string' ? pending : pending.src;
            const status = typeof pending === 'string' ? 'uploading' : pending.status;
            const discardPending = () => {
              if (status === 'queued') {
                const task = fotoTasksFor(syncQueue, tipo, recordId).find((t) => (t.payload.clientId || t.tempId) === pending.id);
                if (task) cancelQueuedTask(task.tempId);
              }
              setPendingPhotos((prev) => prev.filter((_, idx) => idx !== i));
            };
            return (
            <div
              key={typeof pending === 'string' ? `pending_${i}` : pending.id}
              className={`relative aspect-square rounded-2xl overflow-hidden border-2 border-dashed bg-slate-105 dark:bg-slate-900/60 shadow-sm ${status === 'error' ? 'border-rose-400' : status === 'queued' ? 'border-amber-400' : 'border-blue-400'}`}
            >
              <img src={src} alt="Pendiente de subir" className="w-full h-full object-cover" />
              <div className={`absolute bottom-1.5 left-1.5 flex items-center gap-1 text-white text-[8px] font-extrabold px-1.5 py-0.5 rounded-md uppercase tracking-wider select-none shadow-sm ${status === 'error' ? 'bg-rose-600' : status === 'queued' ? 'bg-amber-600' : 'bg-blue-600'}`}>
                {status === 'queued' && <CloudOff size={9} />}
                {status === 'error' ? 'Reintentar' : status === 'queued' ? 'Sin conexión' : 'Subiendo'}
              </div>
              <button
                type="button"
                onClick={discardPending}
                className="absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-red-650/90 text-white hover:bg-red-700 transition shadow-md cursor-pointer border border-white/10"
                title="Descartar foto"
              >
                <X size={12} />
              </button>
            </div>
            );
          })}
      </div>

      {/* Botones de captura: tomar foto y elegir de galería, por separado */}
      {canAdd && (
        <div className="flex flex-wrap gap-2.5">
          <Button type="button" variant="secondary" icon={Camera} onClick={() => cameraInputRef.current?.click()}>
            Tomar foto
          </Button>
          <Button type="button" variant="secondary" icon={Images} onClick={() => galleryInputRef.current?.click()}>
            Elegir de galería
          </Button>
        </div>
      )}

      {/* Save Button for pending photos — solo reintenta las que fallaron
          de verdad; las 'queued' (offline) las sube sola el sincronizador
          global apenas vuelve la conexión. */}
      {pendingPhotos.some((p) => (typeof p === 'string' ? true : p.status === 'error')) && (
        <div className="flex justify-end pt-3 border-t border-slate-150 dark:border-slate-800">
          <Button
            onClick={handleSavePending}
            disabled={uploading}
            variant="primary"
            className="flex items-center gap-2 cursor-pointer shadow-premium font-sans"
          >
            {uploading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Camera size={14} />
            )}
            <span>Reintentar imágenes</span>
          </Button>
        </div>
      )}

      {/* Tomar foto: fuerza cámara trasera en móvil */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />
      {/* Elegir de galería: sin capture, abre el selector de archivos/fotos */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />

      {viewerIndex !== null && photos[viewerIndex] && (
        <EvidenceLightbox
          photos={photos}
          index={viewerIndex}
          isAdmin={isAdmin}
          onClose={closeViewer}
          onPrev={showPrev}
          onNext={showNext}
          onDelete={handleDelete}
        />
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        tone="danger"
        title="Eliminar evidencia"
        description="Esta acción no eliminará la recepción, solo esta foto. No se puede deshacer."
        confirmLabel="Eliminar foto"
        loadingLabel="Eliminando…"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        tone="danger"
        title="Eliminar evidencias seleccionadas"
        description={`Se eliminarán ${selectedPhotoIds.length} foto(s) de evidencia. Esta acción no eliminará la recepción y no se puede deshacer.`}
        confirmLabel={`Eliminar ${selectedPhotoIds.length} foto(s)`}
        loadingLabel="Eliminando…"
        loading={deleting}
        onConfirm={confirmBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </div>
  );
}

function EvidenceLightbox({ photos, index, isAdmin, onClose, onPrev, onNext, onDelete }) {
  const photo = photos[index];
  const src = typeof photo === 'string' ? photo : photo.ruta;
  const canDelete = isAdmin && photo.id && !photo.id.startsWith('legacy_');

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-950/95 animate-fade-in" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between px-4 py-3 pt-safe text-white shrink-0">
        <span className="text-sm font-bold tabular-nums">{index + 1} / {photos.length}</span>
        <div className="flex items-center gap-2">
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(photo)}
              className="p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-red-600 transition-colors cursor-pointer"
              title="Eliminar evidencia"
            >
              <Trash2 size={18} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
            title="Cerrar"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="relative flex-1 flex items-center justify-center px-2 pb-safe overflow-hidden">
        {photos.length > 1 && (
          <button
            type="button"
            onClick={onPrev}
            className="absolute left-1 sm:left-4 top-1/2 -translate-y-1/2 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Anterior"
          >
            <ChevronLeft size={22} />
          </button>
        )}
        <img src={src} alt={`Evidencia ${index + 1}`} className="max-h-full max-w-full object-contain select-none" />
        {photos.length > 1 && (
          <button
            type="button"
            onClick={onNext}
            className="absolute right-1 sm:right-4 top-1/2 -translate-y-1/2 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Siguiente"
          >
            <ChevronRight size={22} />
          </button>
        )}
      </div>
    </div>
  );
}
