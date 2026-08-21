import React, { useState } from 'react';
import { Save } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';
import TextArea from '@/components/ui/TextArea';
import Select from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import BackButton from '@/components/ui/BackButton';
import MultiActividades from '@/components/ui/MultiActividades';
import PhotoCapture from '@/components/ui/PhotoCapture';
import ItemPicker from '@/components/ui/ItemPicker';
import { focusFirstError } from '@/lib/formFocus';

export default function EjecucionFormModal({ open, onClose, onSave, items = [], catalogos, prefillItemId, today, validaciones = [] }) {
  const blank = { itemId: '', fecha: today, actividades: [], turno: '', estadoCheck: 'OK', observaciones: '' };
  // ojo: el modal se monta ya "open" con prefillItemId puesto, así que la guarda de abajo
  // (compara con prevOpen/prevPrefillItemId) nunca dispara en el primer render. Sin este
  // useState perezoso el material preseleccionado se perdía siempre.
  const [form, setForm] = useState(() => ({ ...blank, itemId: prefillItemId || '' }));
  const [photos, setPhotos] = useState([]);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const isDirty = photos.length > 0 || Object.entries(form).some(([k, v]) => {
    if (k === 'itemId') return v && v !== (prefillItemId || '');
    if (k === 'fecha') return v !== today;
    if (k === 'actividades') return v.length > 0;
    return Boolean(v);
  });

  const [prevOpen, setPrevOpen] = useState(open);
  const [prevPrefillItemId, setPrevPrefillItemId] = useState(prefillItemId);

  if (open !== prevOpen || prefillItemId !== prevPrefillItemId) {
    setPrevOpen(open);
    setPrevPrefillItemId(prefillItemId);
    if (open) {
      setForm({ ...blank, itemId: prefillItemId || '' });
      setPhotos([]);
      setErrors({});
    }
  }

  // itemId es UUID (o id temporal offline), no mayusculizar o se rompe el find en el ItemPicker
  const set = (k) => (v) => {
    const finalVal = (typeof v === 'string' && k !== 'itemId') ? v.toUpperCase() : v;
    setForm((f) => ({ ...f, [k]: finalVal }));
  };

  const minPhotosRule = validaciones?.find(r => r.id === 'min_photos_preservacion');
  const minPhotos = minPhotosRule && minPhotosRule.activo === 1 ? Number(minPhotosRule.valor) || 0 : 0;

  function validate() {
    const e = {};
    if (!form.itemId) e.itemId = 'Selecciona el ítem que se revisó';
    if (!form.fecha) e.fecha = 'Ingresa la fecha del chequeo';
    else if (form.fecha > today) e.fecha = 'La fecha no puede ser futura';
    if (!form.turno) e.turno = 'Selecciona el turno';
    if (!form.actividades.length) e.actividades = 'Marca al menos una actividad realizada';
    if (minPhotos > 0 && photos.length < minPhotos) {
      e.photos = `Se requieren al menos ${minPhotos} fotos de evidencia (tienes ${photos.length})`;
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
      await onSave({ ...form, photos });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} wide isDirty={isDirty} title="Registrar Ejecución de Preservación" subtitle="Registra un chequeo preventivo periódico según protocolo asignado.">
      <form onSubmit={handleSubmit} className="space-y-5 font-sans">
        <Field label="Ítem preservado" required error={errors.itemId} name="itemId">
          <ItemPicker items={items} value={form.itemId} onChange={set('itemId')} autoFocus />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Fecha del chequeo" required error={errors.fecha} name="fecha">
            <TextInput type="date" max={today} value={form.fecha} onChange={(e) => set('fecha')(e.target.value)} error={errors.fecha} />
          </Field>
          <Field label="Turno" required error={errors.turno} name="turno">
            <Select value={form.turno} onChange={(e) => set('turno')(e.target.value)} options={catalogos.turnos} placeholder="Seleccionar…" error={errors.turno} />
          </Field>
        </div>

        <Field label="Actividades realizadas" required error={errors.actividades} hint="puedes marcar varias" name="actividades">
          <MultiActividades value={form.actividades} onChange={set('actividades')} error={errors.actividades} />
        </Field>

        <Field label="Estado del chequeo" required>
          <Select value={form.estadoCheck} onChange={(e) => set('estadoCheck')(e.target.value)} options={catalogos.estadosCheck} />
        </Field>

        <Field label="Observaciones">
          <TextArea value={form.observaciones} onChange={(e) => set('observaciones')(e.target.value)} placeholder="Escribe hallazgos, novedades, estado físico del equipo…" />
        </Field>

        <Field label="Evidencia fotográfica (Chequeo)" required={minPhotos > 0} error={errors.photos} name="photos">
          <PhotoCapture photos={photos} onChange={setPhotos} />
        </Field>

        <div className="flex justify-end gap-3 border-t border-slate-150 dark:border-slate-800/80 pt-4 mt-6">
          <BackButton onBack={onClose} isDirty={isDirty} label="Atrás" />
          <Button type="submit" variant="confirm" icon={Save} loading={submitting} disabled={submitting}>{submitting ? 'Guardando…' : 'Registrar chequeo'}</Button>
        </div>
      </form>
    </Modal>
  );
}
