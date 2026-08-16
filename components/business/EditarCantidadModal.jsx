import React, { useState } from 'react';
import { Save, Inbox, Loader2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import TextInput from '@/components/ui/TextInput';
import Button from '@/components/ui/Button';
import { formatDisplay } from '@/lib/helpers';

// Atajo desde Materiales/Stock: "Stock inicial" y "Egreso" son sumas de
// movimientos (ver ItemsGrid.jsx), no un dato propio — clic acá abre el
// o los movimientos detrás de esa suma para corregir la cantidad
// directamente, sin tener que ir a buscarlos a Movimientos. El stock se
// recalcula solo apenas se guarda (misma cuenta de siempre,
// computeStock), no hace falta ningún paso extra.
export default function EditarCantidadModal({ open, onClose, item, tipo, movimientos = [], onEditMovimiento, showToast }) {
  const [valores, setValores] = useState({});
  const [busyId, setBusyId] = useState(null);

  if (!open) return null;

  const setValor = (movId, val) => setValores((prev) => ({ ...prev, [movId]: val }));

  const handleGuardar = async (mov) => {
    const nueva = Number(valores[mov.id] ?? mov.cantidad);
    if (!Number.isFinite(nueva) || nueva <= 0) {
      showToast?.('La cantidad debe ser un número mayor a 0', 'error');
      return;
    }
    if (nueva === mov.cantidad) return;
    setBusyId(mov.id);
    try {
      await onEditMovimiento(mov.id, { cantidad: nueva });
      showToast?.('Cantidad actualizada — el stock se recalculó solo.');
    } finally {
      setBusyId(null);
    }
  };

  const titulo = tipo === 'Entrada' ? 'Editar cantidad recibida' : 'Editar cantidad despachada';

  return (
    <Modal open={open} onClose={onClose} title={titulo} subtitle={item?.descripcion}>
      <div className="space-y-3 font-sans">
        {movimientos.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-250 dark:border-slate-800 px-4 py-8 text-center">
            <Inbox size={20} className="text-slate-350 dark:text-slate-600" />
            <p className="text-xs font-semibold text-slate-450 dark:text-slate-550">
              Este material no tiene movimientos de {tipo === 'Entrada' ? 'entrada' : 'salida'} para corregir.
            </p>
          </div>
        )}

        {movimientos.map((mov) => (
          <div key={mov.id} className="rounded-2xl border border-slate-200/70 dark:border-slate-800/70 bg-white dark:bg-slate-900/70 p-3.5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">{formatDisplay(mov.fecha)}</p>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {tipo === 'Entrada' ? `Guía ${mov.guia || '—'}` : `FMR ${mov.fmr || '—'} · Picking ${mov.pickingTicket || '—'}`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <TextInput
                  type="number"
                  min={1}
                  step={1}
                  className="w-24"
                  value={valores[mov.id] ?? mov.cantidad}
                  onChange={(e) => setValor(mov.id, e.target.value)}
                />
                <Button
                  type="button"
                  variant="confirm"
                  size="sm"
                  icon={busyId === mov.id ? Loader2 : Save}
                  loading={busyId === mov.id}
                  disabled={Number(valores[mov.id] ?? mov.cantidad) === mov.cantidad}
                  onClick={() => handleGuardar(mov)}
                >
                  Guardar
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
