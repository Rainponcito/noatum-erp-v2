import React, { useState, useEffect, useCallback, useRef } from 'react';
import { FileUp, FileText, ClipboardCheck, Clock, CheckCircle2, Trash2, ExternalLink, Loader2, Bell, BellOff } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import Skeleton from '@/components/ui/Skeleton';
import SearchInput from '@/components/ui/SearchInput';
import Modal from '@/components/ui/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { useQuickActionContext } from '@/components/ui/QuickActionContext';
import ChequeoGuiaModal from './ChequeoGuiaModal';
import { guiasDespachoService } from '@/lib/services/guiasDespachoService';
import { useGuiasRealtime } from '@/lib/hooks/useGuiasRealtime';
import { formatDisplay } from '@/lib/helpers';
import { isPushSupported, getCurrentPushSubscription, subscribeToPush, unsubscribeFromPush } from '@/lib/push/subscribeClient';
import { hasAdminAccess } from '@/lib/permissions';
import { fuzzyIncludes } from '@/lib/helpers';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

const ESTADO_META = {
  PENDIENTE: { label: 'Pendiente', icon: Clock, tone: 'text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-200 dark:border-amber-500/30' },
  EN_PROCESO: { label: 'En proceso', icon: ClipboardCheck, tone: 'text-blue-700 dark:text-blue-400 bg-blue-500/10 border-blue-200 dark:border-blue-500/30' },
  FINALIZADO: { label: 'Finalizado', icon: CheckCircle2, tone: 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30' },
};

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

function EstadoBadge({ estado }) {
  const meta = ESTADO_META[estado] || ESTADO_META.PENDIENTE;
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${meta.tone}`}>
      <Icon size={12} /> {meta.label}
    </span>
  );
}

// "Guías a chequear": cola compartida de guías de despacho (documento
// PDF/foto) subidas para que otra persona las verifique material por
// material, independiente de si el despacho ya quedó registrado en el
// sistema. Ver app/api/guias-despacho/**.
export default function GuiasDespachoView({ user, showToast }) {
  const [guias, setGuias] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState('TODAS');
  const [searchDraft, setSearchDraft] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [plFile, setPlFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [tomandoId, setTomandoId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [chequeoId, setChequeoId] = useState(null);
  const [pushActivo, setPushActivo] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const fileInputRef = useRef(null);
  const plFileInputRef = useRef(null);

  // Reemplaza al FAB flotante de "Subir guía": la acción aparece al
  // mantener presionado el ícono de esta sección en la barra de
  // navegación de abajo (ver components/ui/QuickActionContext.jsx).
  const { setQuickAction, pendingKey, clearPendingQuickAction } = useQuickActionContext();
  useEffect(() => {
    setQuickAction({ key: 'guias-despacho', actions: [{ label: 'Subir guía', icon: FileUp, tone: 'primary', onClick: () => setUploadOpen(true) }] });
    return () => setQuickAction(null);
  }, [setQuickAction]);

  // El "+" de la hoja "Más" navega acá y pide esta acción antes de que el
  // componente exista (ver bottom-nav-bar.tsx) — se dispara sola apenas
  // monta, sin depender de que esta vista ya estuviera activa.
  useEffect(() => {
    if (pendingKey === 'guias-despacho') {
      clearPendingQuickAction();
      setUploadOpen(true);
    }
  }, [pendingKey, clearPendingQuickAction]);

  useEffect(() => {
    if (!isPushSupported()) return;
    getCurrentPushSubscription().then((sub) => setPushActivo(!!sub)).catch(() => {});
  }, []);

  const handleTogglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushActivo) {
        await unsubscribeFromPush();
        setPushActivo(false);
        showToast?.('Avisos desactivados.');
      } else {
        await subscribeToPush();
        setPushActivo(true);
        showToast?.('Avisos activados: te vamos a notificar cuando haya una guía nueva para chequear.');
      }
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const cargar = useCallback(async () => {
    try {
      const data = await guiasDespachoService.listar();
      setGuias(Array.isArray(data) ? data : []);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { cargar(); }, [cargar]);
  useGuiasRealtime({ enabled: true, onChange: cargar });

  const closeUpload = () => {
    setUploadOpen(false);
    setFile(null);
    setPlFile(null);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    try {
      const data = await fileToDataUrl(file);
      const plData = plFile ? await fileToDataUrl(plFile) : null;
      await guiasDespachoService.subir({
        nombreArchivo: file.name,
        data,
        plNombreArchivo: plFile?.name,
        plData,
      });
      showToast?.('Guía subida correctamente. Quien la tome va a completar sus datos.');
      closeUpload();
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleTomar = async (guia) => {
    setTomandoId(guia.id);
    try {
      const actualizada = await guiasDespachoService.tomar(guia.id);
      // El servidor resuelve el usuario por la cookie de sesión, no por lo
      // que esta pestaña tenga en pantalla — en una tablet compartida esos
      // 2 pueden desincronizarse si otra persona inició sesión en el mismo
      // navegador sin recargar esta pestaña. Avisar de inmediato en vez de
      // dejar que la guía quede atribuida a alguien sin que nadie lo note.
      if (actualizada.tomada_por && actualizada.tomada_por !== nombre) {
        showToast?.(`Ojo: esta guía quedó registrada como tomada por "${actualizada.tomada_por}", no por "${nombre}". Si no fuiste tú, cierra sesión y vuelve a entrar con tu cuenta.`, 'error');
      } else {
        showToast?.('Tomaste esta guía para chequearla.');
      }
      await cargar();
      setChequeoId(guia.id);
    } catch (err) {
      showToast?.(err.message, 'error');
      await cargar();
    } finally {
      setTomandoId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await guiasDespachoService.eliminar(deleteTarget.id);
      showToast?.('Guía eliminada.');
      setDeleteTarget(null);
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const nombre = user?.name || user?.username;
  const isAdmin = hasAdminAccess(user?.role);
  // No había forma de buscar una guía puntual acá, solo filtrar por
  // estado — con muchas guías en la cola había que scrollear a mano
  // hasta encontrarla. fuzzyIncludes ignora tildes/mayúsculas/guiones
  // (ej. "12345" encuentra "GD-12345").
  const q = searchDraft.trim();
  const filtered = guias
    .filter((g) => filtro === 'TODAS' || g.estado === filtro)
    .filter((g) => !q || (
      fuzzyIncludes(g.numero_guia, q) ||
      fuzzyIncludes(g.camion, q) ||
      fuzzyIncludes(g.oc, q) ||
      fuzzyIncludes(g.descripcion, q) ||
      fuzzyIncludes(g.codigo, q) ||
      fuzzyIncludes(g.subido_por, q) ||
      fuzzyIncludes(g.tomada_por, q)
    ));

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Bodega · Control cruzado"
        title="Guías a chequear"
        subtitle="Guías de despacho subidas para que otra persona las verifique material por material, de forma independiente."
        actions={(
          <>
            {isPushSupported() && (
              <Button
                variant={pushActivo ? 'secondary' : 'ghost'}
                icon={pushBusy ? Loader2 : pushActivo ? Bell : BellOff}
                loading={pushBusy}
                onClick={handleTogglePush}
                title={pushActivo ? 'Desactivar avisos de guías nuevas' : 'Avisarme cuando haya una guía nueva'}
              >
                {pushActivo ? 'Avisos activados' : 'Activar avisos'}
              </Button>
            )}
            <div className="hidden md:block">
              <Button variant="primary" icon={FileUp} onClick={() => setUploadOpen(true)}>Subir guía</Button>
            </div>
          </>
        )}
      />

      <div data-tour="guias-toolbar" className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-850 border border-slate-200 dark:border-slate-800/80" role="group">
          {['TODAS', 'PENDIENTE', 'EN_PROCESO', 'FINALIZADO'].map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFiltro(key)}
              className={`px-3 py-1.5 text-xs font-bold transition-all rounded-md cursor-pointer ${
                filtro === key
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
              }`}
            >
              {key === 'TODAS' ? 'Todas' : ESTADO_META[key].label}
            </button>
          ))}
        </div>
        <SearchInput
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
          onClear={() => setSearchDraft('')}
          placeholder="Buscar por N° de guía, camión, OC o quién la subió…"
          className="w-full sm:max-w-xs"
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} padding="p-4" className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-20 rounded-full shrink-0" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-2.5 w-full" />
                <Skeleton className="h-2.5 w-5/6" />
                <Skeleton className="h-2.5 w-3/4" />
              </div>
              <Skeleton className="h-8 w-24 rounded-lg" />
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={q ? 'Sin resultados para esa búsqueda' : 'No hay guías en esta categoría'}
          subtitle={q ? 'Prueba con otro N° de guía, camión u OC.' : 'Sube una guía de despacho (PDF o foto) para que alguien la chequee.'}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 anim-stagger">
          {filtered.map((g) => {
            const puedeTomar = g.estado === 'PENDIENTE';
            const esMia = g.tomada_por === nombre;
            const puedeContinuar = g.estado === 'EN_PROCESO' && (esMia || isAdmin);
            return (
              <Card key={g.id} padding="p-4" className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-slate-450">{g.codigo}</p>
                    {g.numero_guia || g.camion ? (
                      <>
                        <p className="mt-0.5 truncate text-sm font-bold text-slate-800 dark:text-slate-200">
                          Guía N° {g.numero_guia || '—'}
                        </p>
                        <p className="truncate text-xs font-bold text-slate-500 dark:text-slate-400">
                          Camión {g.camion || '—'}
                        </p>
                      </>
                    ) : (
                      <p className="mt-0.5 truncate text-sm font-bold text-amber-600 dark:text-amber-400">
                        Datos sin completar
                      </p>
                    )}
                  </div>
                  <EstadoBadge estado={g.estado} />
                </div>

                <div className="space-y-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {g.oc && <p>OC <span className="text-slate-700 dark:text-slate-300">{g.oc}</span></p>}
                  {g.descripcion && <p className="truncate" title={g.descripcion}>{g.descripcion}</p>}
                  <p className="truncate" title={g.nombre_archivo}>Archivo: {g.nombre_archivo}</p>
                  <p>Subida por <span className="text-slate-700 dark:text-slate-300">{g.subido_por}</span> · {formatDisplay(g.created_at?.slice(0, 10)) || '—'}</p>
                  {g.tomada_por && <p>Tomada por <span className="text-slate-700 dark:text-slate-300">{g.tomada_por}</span></p>}
                  {g.finalizada_por && <p>Finalizada por <span className="text-slate-700 dark:text-slate-300">{g.finalizada_por}</span></p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {puedeTomar && (
                    <Button size="sm" variant="primary" icon={ClipboardCheck} loading={tomandoId === g.id} disabled={tomandoId === g.id} onClick={() => handleTomar(g)}>
                      Tomar
                    </Button>
                  )}
                  {puedeContinuar && (
                    <Button size="sm" variant="confirm" icon={ClipboardCheck} onClick={() => setChequeoId(g.id)}>
                      Continuar chequeo
                    </Button>
                  )}
                  {g.estado === 'FINALIZADO' && (
                    <Button size="sm" variant="secondary" icon={ClipboardCheck} onClick={() => setChequeoId(g.id)}>
                      Ver chequeo
                    </Button>
                  )}
                  {g.estado === 'EN_PROCESO' && !puedeContinuar && (
                    <span className="text-[11px] font-bold text-slate-450">En chequeo por {g.tomada_por}</span>
                  )}
                  {isAdmin && (
                    <button type="button" onClick={() => setDeleteTarget(g)} title="Eliminar guía" className="ml-auto p-1.5 rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 transition-colors cursor-pointer">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={uploadOpen} onClose={closeUpload} title="Subir guía de despacho" size="sm" isDirty={!!file || !!plFile}>
        <form onSubmit={handleUpload} className="space-y-4">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Solo el archivo — quien tome la guía para chequearla completa después el N° de guía, camión, OC y el resto de los datos.
          </p>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[110px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-4 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-blue-600 dark:hover:bg-blue-950/20 cursor-pointer"
          >
            <FileUp size={24} className="text-blue-600 dark:text-blue-300" />
            <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Guía de despacho</span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">PDF, JPG, PNG o WEBP · máximo 10 MB</span>
            {file && <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-900/40 dark:text-blue-200">{file.name}</span>}
          </button>
          <input ref={fileInputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />

          <button
            type="button"
            onClick={() => plFileInputRef.current?.click()}
            className="flex min-h-[110px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-4 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-blue-600 dark:hover:bg-blue-950/20 cursor-pointer"
          >
            <FileUp size={24} className="text-blue-600 dark:text-blue-300" />
            <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Packing list (opcional)</span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">PDF, JPG, PNG o WEBP · máximo 10 MB</span>
            {plFile && <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-900/40 dark:text-blue-200">{plFile.name}</span>}
          </button>
          <input ref={plFileInputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => setPlFile(e.target.files?.[0] || null)} />

          <div className="flex justify-end gap-3 pt-2">
            <Button type="submit" variant="primary" icon={uploading ? Loader2 : FileUp} loading={uploading} disabled={!file || uploading}>
              {uploading ? 'Subiendo…' : 'Subir guía'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        tone="danger"
        title="Eliminar guía"
        description={deleteTarget ? `Se eliminará la guía ${deleteTarget.codigo} y todo su chequeo. Esta acción no se puede deshacer.` : ''}
        confirmLabel="Eliminar guía"
        loadingLabel="Eliminando…"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {chequeoId && (
        <ChequeoGuiaModal
          guiaId={chequeoId}
          user={user}
          showToast={showToast}
          onClose={() => setChequeoId(null)}
          onChanged={cargar}
        />
      )}
    </div>
  );
}
