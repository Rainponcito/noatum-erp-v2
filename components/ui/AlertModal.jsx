import React from 'react';
import { AlertTriangle, Info, XCircle } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';

const TONES = {
  error: {
    icon: XCircle,
    box: 'border-rose-200 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/20',
    iconColor: 'text-rose-600 dark:text-rose-400',
    textColor: 'text-rose-800 dark:text-rose-300',
  },
  warning: {
    icon: AlertTriangle,
    box: 'border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20',
    iconColor: 'text-amber-600 dark:text-amber-400',
    textColor: 'text-amber-800 dark:text-amber-300',
  },
  info: {
    icon: Info,
    box: 'border-blue-200 dark:border-blue-900/40 bg-blue-50 dark:bg-blue-950/20',
    iconColor: 'text-blue-600 dark:text-blue-400',
    textColor: 'text-blue-800 dark:text-blue-300',
  },
};

// Modal bloqueante único y reutilizable para explicaciones que requieren
// que el usuario las lea y confirme antes de seguir (a diferencia de un
// Toast, que desaparece solo). Pensado para casos como "no se puede
// eliminar este material porque tiene protocolos asociados": el mensaje
// debe quedar visible hasta que el usuario lo cierre, nunca un error
// técnico crudo. Un solo botón "Entendido".
export default function AlertModal({
  open,
  tone = 'error',
  title = 'Aviso',
  message,
  children,
  closeLabel = 'Entendido',
  onClose,
}) {
  if (!open) return null;
  const t = TONES[tone] || TONES.error;
  const Icon = t.icon;

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="space-y-4">
        <div className={`flex items-start gap-3 rounded-xl border p-3.5 ${t.box}`}>
          <Icon size={18} className={`mt-0.5 shrink-0 ${t.iconColor}`} />
          <p className={`text-xs font-semibold ${t.textColor}`}>{message}</p>
        </div>

        {children}

        <div className="flex items-center justify-end pt-1">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {closeLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
