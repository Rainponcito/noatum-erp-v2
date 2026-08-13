import React from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';

const TONES = {
  danger: {
    icon: AlertTriangle,
    box: 'border-rose-200 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/20',
    iconColor: 'text-rose-600 dark:text-rose-400',
    textColor: 'text-rose-800 dark:text-rose-300',
    buttonVariant: 'danger',
  },
  warning: {
    icon: AlertTriangle,
    box: 'border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20',
    iconColor: 'text-amber-600 dark:text-amber-400',
    textColor: 'text-amber-800 dark:text-amber-300',
    buttonVariant: 'warning',
  },
  info: {
    icon: Info,
    box: 'border-blue-200 dark:border-blue-900/40 bg-blue-50 dark:bg-blue-950/20',
    iconColor: 'text-blue-600 dark:text-blue-400',
    textColor: 'text-blue-800 dark:text-blue-300',
    buttonVariant: 'primary',
  },
};

// Modal de confirmación/advertencia único y reutilizable para toda la app —
// reemplaza cualquier window.confirm() suelto. `tone` decide color e ícono
// ("danger" para borrados/acciones destructivas, "warning" para avisos no
// destructivos, "info" para confirmaciones neutras). `children` permite
// agregar contenido extra (ej. una lista de identificación del registro)
// sin crear un modal distinto para cada pantalla.
export default function ConfirmDialog({
  open,
  tone = 'danger',
  title,
  description,
  children,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  confirmIcon: ConfirmIcon,
  loading = false,
  loadingLabel = 'Procesando…',
  confirmDisabled = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;
  const t = TONES[tone] || TONES.danger;
  const Icon = t.icon;

  return (
    <Modal open={open} onClose={loading ? () => {} : onCancel} title={title} size="sm">
      <div className="space-y-4">
        {description && (
          <div className={`flex items-start gap-3 rounded-xl border p-3.5 ${t.box}`}>
            <Icon size={18} className={`mt-0.5 shrink-0 ${t.iconColor}`} />
            <p className={`text-xs font-semibold ${t.textColor}`}>{description}</p>
          </div>
        )}

        {children}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={t.buttonVariant}
            size="sm"
            icon={loading ? undefined : ConfirmIcon}
            loading={loading}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {loading ? loadingLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
