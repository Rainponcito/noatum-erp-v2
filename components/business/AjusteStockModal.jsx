import React, { useState } from 'react';
import { Save } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';
import TextArea from '@/components/ui/TextArea';
import Button from '@/components/ui/Button';

// Ajustar stock a pedido de un usuario: el stock no se guarda como dato
// propio (se calcula sumando movimientos, ver computeStock en
// lib/helpers.js), así que "ajustarlo" en realidad crea un movimiento de
// Entrada o Salida por la diferencia — el servidor decide la dirección y
// la cantidad, acá solo se manda el número final que debería quedar. El
// motivo es obligatorio: queda como el detalle de ese movimiento, para
// que el porqué del ajuste no se pierda.
export default function AjusteStockModal({ open, onClose, item, stockActual, onConfirm }) {
  const [nuevoStock, setNuevoStock] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setNuevoStock(String(stockActual ?? ''));
      setMotivo('');
      setError('');
    }
  }

  if (!open) return null;

  const isDirty = nuevoStock !== String(stockActual ?? '') || motivo.trim().length > 0;

  async function handleSubmit(ev) {
    ev.preventDefault();
    if (submitting) return;
    const valor = Number(nuevoStock);
    if (!Number.isFinite(valor) || valor < 0 || !Number.isInteger(valor)) {
      setError('El nuevo stock debe ser un número entero mayor o igual a 0');
      return;
    }
    if (!motivo.trim()) {
      setError('Cuenta brevemente por qué estás ajustando el stock');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const ok = await onConfirm(valor, motivo.trim());
      if (ok !== false) onClose();
    } finally {
      setSubmitting(false);
    }
  }

  const delta = Number(nuevoStock) - Number(stockActual ?? 0);

  return (
    <Modal open={open} onClose={onClose} isDirty={isDirty} title="Ajustar stock" subtitle={item?.descripcion}>
      <form onSubmit={handleSubmit} className="space-y-4 font-sans">
        <Field label="Stock actual">
          <TextInput value={`${stockActual ?? 0} ${item?.unidad || ''}`} disabled />
        </Field>
        <Field label="Nuevo stock" required error={error}>
          <TextInput
            type="number"
            min={0}
            step={1}
            value={nuevoStock}
            onChange={(e) => setNuevoStock(e.target.value)}
            error={error}
          />
        </Field>
        {nuevoStock !== '' && Number.isFinite(delta) && delta !== 0 && (
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Esto va a crear un movimiento de <strong className={delta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>{delta > 0 ? `Entrada de +${delta}` : `Salida de ${delta}`}</strong>.
          </p>
        )}
        <Field label="Motivo del ajuste" required>
          <TextArea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ej: conteo físico, material dañado, error de carga anterior…"
            rows={3}
          />
        </Field>
        <div className="flex justify-end gap-3 border-t-2 border-slate-200 dark:border-slate-800 pt-4 mt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>Cancelar</Button>
          <Button type="submit" variant="confirm" icon={Save} loading={submitting} disabled={submitting}>
            {submitting ? 'Ajustando…' : 'Ajustar stock'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
