import React, { useState, useMemo } from 'react';
import { Camera, ChevronDown, ChevronRight, Calendar, User, Trash2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import ProtocolBadge from '@/components/ui/ProtocolBadge';
import EvidenceManager from '@/components/business/EvidenceManager';
import { displayNoatumCode, formatDisplay } from '@/lib/helpers';
import { EVIDENCE_DELETE_ROLES, ROLES } from '@/lib/permissions';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

// Historial de chequeos de preservación de un material, con acceso a sus
// evidencias fotográficas (equivalente al sistema ya usado en Recepciones
// y Despachos vía EvidenceManager). Las fotos de cada chequeo se cargan
// únicamente cuando el usuario expande ese chequeo puntual — no se
// precargan todas al abrir el modal.
export default function PreservacionHistorialModal({ open, onClose, item, ejecuciones = [], user, onEvidenceChange, showToast }) {
  const [expandedId, setExpandedId] = useState(null);
  const [deleteExecutionId, setDeleteExecutionId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  // Soporte tiene acceso absoluto (requireRole() lo deja pasar sin mirar
  // la lista de roles del endpoint) — sin esto, el botón se escondía
  // aunque el servidor igual lo permitiera. Mismo criterio que canClassify
  // en CentroPreservacionLista.jsx.
  const canDeleteEvidence = user?.role === ROLES.SOPORTE || EVIDENCE_DELETE_ROLES.includes(user?.role);

  const historial = useMemo(
    () => [...ejecuciones].sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))),
    [ejecuciones]
  );

  if (!open || !item) return null;

  const handleDeleteExecutionEvidence = async () => {
    if (!deleteExecutionId || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/photos?tipo=ejecucion&recordId=${encodeURIComponent(deleteExecutionId)}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'No se pudieron eliminar las evidencias');
      }
      setDeleteExecutionId(null);
      await onEvidenceChange?.();
      showToast?.('Evidencias eliminadas.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Historial de Preservación"
      subtitle={`${displayNoatumCode(item)} — ${item.descripcion}`}
    >
      <div className="space-y-3 font-sans">
        {historial.length === 0 ? (
          <EmptyState icon={Calendar} title="Sin chequeos registrados" subtitle="Este material aún no tiene ejecuciones de preservación." />
        ) : (
          historial.map((e) => {
            const isExpanded = expandedId === e.id;
            const actividades = Array.isArray(e.actividades) ? e.actividades : [];
            return (
              <div key={e.id} className="rounded-xl border-2 border-slate-200 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : e.id)}
                  className="w-full min-h-[44px] flex items-center gap-3 px-4 py-3 bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors cursor-pointer text-left"
                  aria-expanded={isExpanded}
                >
                  {isExpanded ? (
                    <ChevronDown size={16} className="shrink-0 text-slate-400" />
                  ) : (
                    <ChevronRight size={16} className="shrink-0 text-slate-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">{formatDisplay(e.fecha)}</span>
                      <span className="text-xs text-slate-400 dark:text-slate-600">·</span>
                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <User size={11} /> {e.usuario || 'Desconocido'}
                      </span>
                      {e.estadoCheck && <Badge status={e.estadoCheck === 'OK' ? 'En Plazo' : 'Atrasado'} />}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {actividades.length > 0 ? (
                        actividades.map((c) => <ProtocolBadge key={c} codigo={c} />)
                      ) : (
                        <span className="text-xs text-slate-400">Sin protocolos registrados</span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Camera size={13} />
                      {e.fotoCount || 0}
                    </span>
                    {canDeleteEvidence && (e.fotoCount || 0) > 0 && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(event) => { event.stopPropagation(); setDeleteExecutionId(e.id); }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            event.stopPropagation();
                            setDeleteExecutionId(e.id);
                          }
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
                        aria-label="Eliminar evidencias de este chequeo"
                        title="Eliminar evidencias"
                      >
                        <Trash2 size={14} />
                      </span>
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="p-4 border-t-2 border-slate-200 dark:border-slate-800 animate-fade-in space-y-3">
                    {e.observaciones && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        <span className="font-bold text-slate-800 dark:text-slate-200">Observaciones: </span>
                        {e.observaciones}
                      </p>
                    )}
                    <EvidenceManager
                      tipo="ejecucion"
                      recordId={e.id}
                      user={user}
                      showToast={showToast}
                      onUpdate={onEvidenceChange}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      <ConfirmDialog
        open={!!deleteExecutionId}
        tone="danger"
        title="Eliminar evidencias"
        description="Se eliminarán las evidencias asociadas a este chequeo y dejarán de aparecer en el historial. No se puede deshacer."
        confirmLabel="Eliminar evidencias"
        loadingLabel="Eliminando…"
        loading={deleting}
        onConfirm={handleDeleteExecutionEvidence}
        onCancel={() => setDeleteExecutionId(null)}
      />
    </Modal>
  );
}
