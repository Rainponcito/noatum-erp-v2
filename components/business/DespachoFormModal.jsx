import React, { useState } from 'react';
import { Save } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';
import Select from '@/components/ui/Select';
import CreatableSelect from '@/components/ui/CreatableSelect';
import TextArea from '@/components/ui/TextArea';
import Button from '@/components/ui/Button';
import BackButton from '@/components/ui/BackButton';
import PhotoCapture from '@/components/ui/PhotoCapture';
import ItemPicker from '@/components/ui/ItemPicker';
import { computeStock } from '@/lib/helpers';
import { focusFirstError } from '@/lib/formFocus';
import LiveLocationBadge from '@/components/business/LiveLocationBadge';

export default function DespachoFormModal({ open, onClose, onSave, items = [], movimientos = [], catalogos, onAddCatalogo, today, user, validaciones = [], showToast }) {
  const blank = { itemId: '', cantidad: '', fmr: '', pickingTicket: '', responsable: '', observaciones: '' };
  const [form, setForm] = useState(blank);
  const [photos, setPhotos] = useState([]);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setForm(blank);
      setPhotos([]);
      setErrors({});
    }
  }

  // `itemId` es un UUID interno, nunca texto libre — mayusculizarlo (como
  // hacía antes esta función para TODO string) rompía la búsqueda
  // `items.find(it => it.id === value)` justo después de elegir un
  // material en el ItemPicker, dando la sensación de que la selección se
  // perdía sola.
  const set = (k) => (v) => {
    const finalVal = (typeof v === 'string' && k !== 'itemId') ? v.toUpperCase() : v;
    setForm((f) => ({ ...f, [k]: finalVal }));
  };

  const stockDisponible = form.itemId ? computeStock(form.itemId, movimientos).actual : null;
  const itemSel = items.find((it) => it.id === form.itemId);

  const isDirty = photos.length > 0 || Object.entries(form).some(([k, v]) => v !== blank[k]);

  const isFmrRequired = validaciones?.find(r => r.id === 'fmr_required')?.activo === 1 && validaciones?.find(r => r.id === 'fmr_required')?.valor === 'true';
  const isPtRequired = validaciones?.find(r => r.id === 'picking_ticket_required')?.activo === 1 && validaciones?.find(r => r.id === 'picking_ticket_required')?.valor === 'true';
  const allowNegative = validaciones?.find(r => r.id === 'allow_negative_stock')?.activo === 1 && validaciones?.find(r => r.id === 'allow_negative_stock')?.valor === 'true';

  function validate() {
    const e = {};
    if (!form.itemId) e.itemId = 'Selecciona el ítem a despachar';
    
    const c = Number(form.cantidad);
    if (!c || c <= 0) e.cantidad = 'Ingresa una cantidad positiva';
    else if (!allowNegative && stockDisponible !== null && c > stockDisponible) {
      e.cantidad = `No hay stock suficiente — disponible: ${stockDisponible}`;
    }
    
    if (!form.responsable) e.responsable = 'Selecciona o agrega un responsable';

    if (isFmrRequired && !form.fmr) {
      e.fmr = 'El FMR es obligatorio según la configuración activa';
    }
    if (isPtRequired && !form.pickingTicket) {
      e.pickingTicket = 'El Picking Ticket es obligatorio según la configuración activa';
    }

    return e;
  }

  async function handleSubmit(ev) {
    ev.preventDefault();
    if (submitting) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      focusFirstError(e);
      return;
    }
    setSubmitting(true);
    try {
      await onSave({ ...form, cantidad: Number(form.cantidad), photos, fecha: today });
      // addDespacho (useMovimientos) nunca rechaza la promesa: cualquier
      // falla la resuelve internamente encolándola offline y avisando por
      // Toast — por eso acá "terminó" siempre significa que corresponde
      // cerrar, nunca hace falta un catch para decidir si cerrar o no.
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} wide isDirty={isDirty} title="Registrar Despacho de Material" subtitle="Registra salidas del inventario de bodega.">
      <form onSubmit={handleSubmit} className="space-y-5 font-sans">
        <LiveLocationBadge showToast={showToast} />
        <Field label="Ítem a despachar" required error={errors.itemId} name="itemId">
          <ItemPicker items={items} value={form.itemId} onChange={set('itemId')} autoFocus />
        </Field>

        {itemSel && (
          <div className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs animate-fade-in ${
            stockDisponible > 0 
              ? 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-slate-650 dark:text-slate-400' 
              : 'border-rose-200 dark:border-rose-900/30 bg-rose-50/30 dark:bg-rose-955/10 text-rose-700 dark:text-rose-400'
          }`}>
            <span className="font-semibold select-none">Stock disponible en {itemSel.ubicacion || 'bodega'}</span>
            <span className={`font-mono text-sm font-extrabold ${stockDisponible > 0 ? 'text-slate-850 dark:text-slate-100' : 'text-rose-600 dark:text-rose-455'}`}>
              {stockDisponible} {itemSel.unidad}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Cantidad a despachar" required error={errors.cantidad} name="cantidad">
            <TextInput type="number" min="1" step="1" value={form.cantidad} onChange={(e) => set('cantidad')(e.target.value)} error={errors.cantidad} placeholder="Ej: 5" />
          </Field>
          <Field label="Responsable del Despacho" required error={errors.responsable} name="responsable">
            <CreatableSelect 
              value={form.responsable} 
              onChange={set('responsable')} 
              options={catalogos.responsables}
              placeholder="Seleccionar…" 
              error={errors.responsable} 
              onAddOption={(v) => onAddCatalogo('responsables', v)} 
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="FMR" required={isFmrRequired} error={errors.fmr} hint="FMR-XXXXXX" name="fmr">
            <TextInput value={form.fmr} onChange={(e) => set('fmr')(e.target.value)} error={errors.fmr} placeholder="Ej: FMR-9240" />
          </Field>
          <Field label="Picking ticket" required={isPtRequired} error={errors.pickingTicket} name="pickingTicket">
            <TextInput value={form.pickingTicket} onChange={(e) => set('pickingTicket')(e.target.value)} error={errors.pickingTicket} placeholder="Ej: PT-8321" />
          </Field>
        </div>

        <Field label="Observaciones">
          <TextArea value={form.observaciones} onChange={(e) => set('observaciones')(e.target.value)} placeholder="Destino, orden de trabajo, motivo de salida…" />
        </Field>

        <Field label="Evidencia fotográfica (Despacho)">
          <PhotoCapture photos={photos} onChange={setPhotos} />
        </Field>

        <div className="flex justify-end gap-3 border-t border-slate-150 dark:border-slate-800/80 pt-4 mt-6">
          <BackButton onBack={onClose} isDirty={isDirty} label="Atrás" />
          <Button type="submit" variant="danger" icon={Save} loading={submitting} disabled={submitting || (!allowNegative && stockDisponible === 0 && user?.role !== 'admin')}>{submitting ? 'Guardando…' : 'Registrar despacho'}</Button>
        </div>
      </form>
    </Modal>
  );
}
