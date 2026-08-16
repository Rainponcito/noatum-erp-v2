import React, { useEffect, useMemo, useState } from 'react';
import { Camera, User, Calendar, ChevronRight, ImageOff, Loader2, X, ChevronLeft, Download, Trash2 } from 'lucide-react';
import { displayNoatumCode, formatDisplay } from '@/lib/helpers';
import Panel from '@/components/ui/Panel';
import Card from '@/components/ui/Card';
import IconTile from '@/components/ui/IconTile';
import EmptyState from '@/components/ui/EmptyState';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { EVIDENCE_DELETE_ROLES, ROLES } from '@/lib/permissions';

async function loadPhotos(recordId) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`/api/photos?tipo=ejecucion&recordId=${encodeURIComponent(recordId)}`, { signal: controller.signal });
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export default function CentroPreservacionEvidencias({ ejecuciones = [], items = [], user, onVerHistorial, onEvidenceChange, showToast, limit = 30 }) {
  const [onlyConEvidencia, setOnlyConEvidencia] = useState(false);
  const [photosByExecution, setPhotosByExecution] = useState({});
  const [viewer, setViewer] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  // Soporte tiene acceso absoluto (ver requireRole.js) — sin esto el
  // botón se escondía aunque el servidor igual lo permitiera.
  const canDelete = user?.role === ROLES.SOPORTE || EVIDENCE_DELETE_ROLES.includes(user?.role);
  const itemsById = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);

  const rows = useMemo(() => {
    let list = [...ejecuciones].sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
    if (onlyConEvidencia) list = list.filter((e) => e.fotoCount > 0);
    return list.slice(0, limit);
  }, [ejecuciones, onlyConEvidencia, limit]);

  useEffect(() => {
    let cancelled = false;
    const withPhotos = rows.filter((e) => e.fotoCount > 0);
    if (!withPhotos.length) {
      setPhotosByExecution({});
      return () => { cancelled = true; };
    }

    setPhotosByExecution((prev) => {
      const next = {};
      for (const e of withPhotos) if (prev[e.id]) next[e.id] = prev[e.id];
      return next;
    });

    for (const e of withPhotos) {
      setPhotosByExecution((prev) => {
        if (prev[e.id]) return prev;
        return { ...prev, [e.id]: { loading: true, photos: [] } };
      });
      loadPhotos(e.id).then((photos) => {
        if (!cancelled) setPhotosByExecution((prev) => ({ ...prev, [e.id]: { loading: false, photos } }));
      });
    }

    return () => { cancelled = true; };
  }, [rows]);

  const viewerPhoto = viewer ? viewer.photos[viewer.index] : null;

  const handleDeletePhoto = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/photos?id=${deleteTarget.photo.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudo eliminar la evidencia');
      }
      setPhotosByExecution((prev) => {
        const current = prev[deleteTarget.executionId];
        if (!current) return prev;
        return {
          ...prev,
          [deleteTarget.executionId]: {
            ...current,
            photos: current.photos.filter((p) => p.id !== deleteTarget.photo.id),
          },
        };
      });
      setViewer((current) => {
        if (!current) return current;
        const photos = current.photos.filter((p) => p.id !== deleteTarget.photo.id);
        if (!photos.length) return null;
        return { ...current, photos, index: Math.min(current.index, photos.length - 1) };
      });
      setDeleteTarget(null);
      await onEvidenceChange?.();
      showToast?.('Evidencia eliminada.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Panel
      title="Evidencias recientes"
      subtitle="Últimos chequeos con evidencia fotográfica registrada"
      actions={
        <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400 select-none cursor-pointer">
          <input type="checkbox" checked={onlyConEvidencia} onChange={(e) => setOnlyConEvidencia(e.target.checked)} className="h-4 w-4 rounded border-slate-300 dark:border-slate-700" />
          Solo con contador de evidencia
        </label>
      }
    >
      {rows.length === 0 ? (
        <EmptyState icon={Camera} title="Sin evidencias para mostrar" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {rows.map((e) => {
            const item = itemsById.get(e.itemId);
            return (
              <Card key={e.id} hoverable padding="p-3.5" className="space-y-3 text-left">
                <div className="flex items-center gap-3">
                  <IconTile icon={Camera} tone="blue" size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                      {item ? `${displayNoatumCode(item)} — ${item.descripcion}` : e.itemId}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span className="flex items-center gap-1"><Calendar size={11} /> {formatDisplay(e.fecha)}</span>
                      <span className="flex items-center gap-1"><User size={11} /> {e.usuario || 'Desconocido'}</span>
                      <span>{e.fotoCount || 0} foto(s)</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => onVerHistorial?.(e.itemId)} className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800" aria-label="Ver historial">
                    <ChevronRight size={16} />
                  </button>
                </div>

                <EvidenceThumbs
                  executionId={e.id}
                  state={photosByExecution[e.id]}
                  expectedCount={e.fotoCount || 0}
                  canDelete={canDelete}
                  onOpen={(photos, index) => setViewer({ photos, index, executionId: e.id, title: item ? `${displayNoatumCode(item)} — ${item.descripcion}` : e.itemId })}
                  onDelete={(photo) => setDeleteTarget({ executionId: e.id, photo })}
                  onRetry={() => {
                    setPhotosByExecution((prev) => ({ ...prev, [e.id]: { loading: true, photos: [] } }));
                    loadPhotos(e.id).then((photos) => setPhotosByExecution((prev) => ({ ...prev, [e.id]: { loading: false, photos } })));
                  }}
                />
              </Card>
            );
          })}
        </div>
      )}

      {viewer && viewerPhoto && (
        // Sin backdrop-blur: con el fondo ya al 95% de opacidad casi no se
        // nota, pero a pantalla completa era carísimo de pintar (ver el
        // mismo criterio en Card.jsx) — una de las causas reales de que
        // abrir este visor se sintiera con frames perdidos.
        <div className="fixed inset-0 z-[80] flex flex-col bg-slate-950/95 text-white animate-fade-in">
          <div className="flex min-h-[64px] items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-black">{viewer.title}</p>
              <p className="text-xs font-semibold text-slate-400">{viewer.index + 1} de {viewer.photos.length}</p>
            </div>
            <div className="flex items-center gap-2">
              <a href={viewerPhoto.ruta} target="_blank" rel="noreferrer" className="flex min-h-[40px] items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-black text-slate-200 transition-colors hover:bg-white/10">
                <Download size={15} /> Abrir
              </a>
              {canDelete && viewerPhoto.id && !String(viewerPhoto.id).startsWith('legacy_') && (
                <button type="button" onClick={() => setDeleteTarget({ executionId: viewer.executionId, photo: viewerPhoto })} className="flex min-h-[40px] items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-black text-rose-200 transition-colors hover:bg-rose-500/20" aria-label="Eliminar evidencia">
                  <Trash2 size={15} /> Eliminar
                </button>
              )}
              <button type="button" onClick={() => setViewer(null)} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/10 hover:text-white" aria-label="Cerrar visor">
                <X size={20} />
              </button>
            </div>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center p-4 sm:p-8">
            {viewer.photos.length > 1 && (
              <button type="button" onClick={() => setViewer((v) => ({ ...v, index: v.index <= 0 ? v.photos.length - 1 : v.index - 1 }))} className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20" aria-label="Imagen anterior">
                <ChevronLeft size={24} />
              </button>
            )}
            <img src={viewerPhoto.ruta} alt={viewerPhoto.nombre || 'Evidencia'} className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl shadow-black/60" />
            {viewer.photos.length > 1 && (
              <button type="button" onClick={() => setViewer((v) => ({ ...v, index: v.index >= v.photos.length - 1 ? 0 : v.index + 1 }))} className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20" aria-label="Imagen siguiente">
                <ChevronRight size={24} />
              </button>
            )}
          </div>
          {viewer.photos.length > 1 && (
            <div className="border-t border-white/10 px-4 py-3">
              <div className="mx-auto flex max-w-5xl gap-2 overflow-x-auto pb-1 scrollbar-thin scrollbar-thumb-white/20">
                {viewer.photos.map((photo, index) => (
                  <button key={photo.id || index} type="button" onClick={() => setViewer((v) => ({ ...v, index }))} className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border transition-all ${index === viewer.index ? 'border-blue-400 ring-2 ring-blue-400/40' : 'border-white/10 opacity-60 hover:opacity-100'}`}>
                    <img src={photo.ruta} alt={photo.nombre || `Evidencia ${index + 1}`} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        tone="danger"
        title="Eliminar evidencia"
        description="Esta foto dejará de verse en las evidencias. No se puede deshacer."
        confirmLabel="Eliminar evidencia"
        loadingLabel="Eliminando…"
        loading={deleting}
        onConfirm={handleDeletePhoto}
        onCancel={() => setDeleteTarget(null)}
      />
    </Panel>
  );
}

function EvidenceThumbs({ state, expectedCount = 0, canDelete, onOpen, onDelete, onRetry }) {
  if (!state && expectedCount <= 0) {
    return <NoImagesState onRetry={onRetry} />;
  }

  if (!state) {
    return <NoImagesState onRetry={onRetry} />;
  }

  if (state.loading) {
    return (
      <div className="flex min-h-[72px] items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-400 dark:border-slate-800 dark:bg-slate-950/50">
        <Loader2 size={14} className="animate-spin text-blue-500" /> Cargando imagenes...
      </div>
    );
  }

  if (!state.photos.length) {
    return <NoImagesState onRetry={onRetry} />;
  }

  return (
    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700">
      {state.photos.slice(0, 6).map((photo, index) => (
        <div key={photo.id || index} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm transition-all hover:border-blue-500 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
          <button type="button" onClick={() => onOpen(state.photos, index)} className="h-full w-full cursor-zoom-in">
            <img src={photo.ruta} alt={photo.nombre || `Evidencia ${index + 1}`} className="h-full w-full object-cover" />
          </button>
          {canDelete && photo.id && !String(photo.id).startsWith('legacy_') && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDelete?.(photo); }}
              className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-rose-600/95 text-white shadow-md ring-1 ring-white/30 transition-colors hover:bg-rose-700"
              aria-label="Eliminar evidencia"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      ))}
      {state.photos.length > 6 && (
        <button type="button" onClick={() => onOpen(state.photos, 6)} className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs font-black text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          +{state.photos.length - 6}
        </button>
      )}
    </div>
  );
}

function NoImagesState({ onRetry }) {
  return (
    <div className="flex min-h-[72px] flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-400 dark:border-slate-800 dark:bg-slate-950/50">
      <ImageOff size={14} /> Sin imagenes cargadas todavia.
      <button type="button" onClick={onRetry} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-black text-blue-600 hover:bg-blue-50 dark:border-slate-800 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-slate-800">
        Reintentar
      </button>
    </div>
  );
}
