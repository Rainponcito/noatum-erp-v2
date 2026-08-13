import React from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';

// Modal de confirmación reutilizable para borrados destructivos —
// reemplaza los `window.confirm` sueltos que no mostraban identificación
// clara del registro ni un estado de carga mientras la eliminación
// estaba en curso. `identificacion` es la lista de pares label/valor a
// mostrar (código Noatum, TAG, Item Code, descripción, etc.) — el
// llamador decide qué mostrar según el tipo de registro.
export default function ConfirmDeleteModal({
  open,
  title = 'Eliminar registro',
  identificacion = [],
  deleting = false,
  confirmLabel = 'Eliminar',
  onConfirm,
  onCancel,
}) {
  if (!open) return null;
  return (
    <Modal open={open} onClose={deleting ? () => {} : onCancel} title={title} size="sm">
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/20 p-3.5">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
          <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">Esta acción no se puede deshacer.</p>
        </div>

        <div className="space-y-1.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          {identificacion.filter((f) => f.valor).map((f) => (
            <div key={f.label} className="flex items-center justify-between gap-3 text-xs">
              <span className="font-semibold text-slate-450">{f.label}</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100 truncate max-w-[65%] text-right">{f.valor}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={deleting}>Cancelar</Button>
          <Button type="button" variant="danger" size="sm" icon={Trash2} loading={deleting} onClick={onConfirm}>
            {deleting ? 'Eliminando…' : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
