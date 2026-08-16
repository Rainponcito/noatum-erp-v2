import React, { useState } from 'react';
import { Save } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';
import Select from '@/components/ui/Select';
import CreatableSelect from '@/components/ui/CreatableSelect';
import TextArea from '@/components/ui/TextArea';
import Button from '@/components/ui/Button';
import { FRECUENCIAS } from '@/lib/constants';
import { focusFirstError } from '@/lib/formFocus';

export default function ItemEditModal({ open, onClose, onSave, catalogos, onAddCatalogo, item }) {
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevItem, setPrevItem] = useState(item);

  if (open !== prevOpen || item !== prevItem) {
    setPrevOpen(open);
    setPrevItem(item);
    if (open && item) {
      setForm({ ...item });
      setErrors({});
    }
  }

  if (!open || !form) return null;

  // Sin esto, tocar afuera del modal (o la X, o Escape) mientras se
  // escribe cerraba todo sin avisar — "se borra el progreso" reportado
  // por un usuario. Mismo mecanismo que ya usa NuevaRecepcionModal.jsx:
  // si hay algo distinto al item original, Modal.jsx pide confirmar
  // antes de descartar en vez de cerrar directo.
  const isDirty = item ? Object.keys(form).some((k) => (form[k] ?? '') !== (item[k] ?? '')) : false;

  const set = (k) => (v) => {
    const finalVal = (typeof v === 'string') ? v.toUpperCase() : v;
    setForm((f) => ({ ...f, [k]: finalVal }));
  };

  function validate(f) {
    const e = {};
    if (!f.descripcion.trim()) e.descripcion = 'La descripción es obligatoria';
    if (!f.proveedor) e.proveedor = 'Selecciona o agrega un proveedor';
    if (!f.unidad) e.unidad = 'Selecciona una unidad';
    if (String(f.estado || '').toUpperCase() === 'ACTIVO' && f.tipoResguardo && !f.frecuencia) e.frecuencia = 'Selecciona la frecuencia';
    return e;
  }

  async function handleSubmit(ev) {
    ev.preventDefault();
    if (submitting) return;
    const e = validate(form);
    setErrors(e);
    if (Object.keys(e).length) {
      focusFirstError(e);
      return;
    }
    setSubmitting(true);
    try {
      await onSave(form);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} wide isDirty={isDirty} title="Editar Clasificación de Material" subtitle={`Código Noatum: ${form.id}`}>
      <form onSubmit={handleSubmit} className="space-y-4 font-sans">
        <Field label="Descripción" required error={errors.descripcion} name="descripcion">
          <TextInput value={form.descripcion} onChange={(e) => set('descripcion')(e.target.value)} error={errors.descripcion} />
        </Field>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Proveedor" required error={errors.proveedor} name="proveedor">
            <CreatableSelect 
              value={form.proveedor} 
              onChange={set('proveedor')} 
              options={catalogos.proveedores}
              placeholder="Seleccionar…" 
              error={errors.proveedor} 
              onAddOption={(v) => onAddCatalogo('proveedores', v)} 
            />
          </Field>
          <Field label="Unidad" required error={errors.unidad} name="unidad">
            <Select value={form.unidad} onChange={(e) => set('unidad')(e.target.value)} options={catalogos.unidades} error={errors.unidad} />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="TAG"><TextInput value={form.tag} onChange={(e) => set('tag')(e.target.value)} /></Field>
          <Field label="Item Code"><TextInput value={form.itemCode} onChange={(e) => set('itemCode')(e.target.value)} /></Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="N° Guía"><TextInput value={form.guia || ''} onChange={(e) => set('guia')(e.target.value)} /></Field>
          <Field label="Orden de compra"><TextInput value={form.ordenCompra || ''} onChange={(e) => set('ordenCompra')(e.target.value)} /></Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Ubicación" required>
            <CreatableSelect 
              value={form.ubicacion} 
              onChange={set('ubicacion')} 
              options={catalogos.ubicaciones}
              placeholder="Seleccionar…" 
              onAddOption={(v) => onAddCatalogo('ubicaciones', v)} 
            />
          </Field>
          <Field label="Custodia" required>
            <CreatableSelect 
              value={form.custodia} 
              onChange={set('custodia')} 
              options={catalogos.custodios}
              placeholder="Seleccionar…" 
              onAddOption={(v) => onAddCatalogo('custodios', v)} 
            />
          </Field>
        </div>

        <Field label="Estado del ítem" required>
          <Select value={form.estado} onChange={(e) => set('estado')(e.target.value)} options={['Activo', 'Entregado']} />
        </Field>

        {form.estado === 'Activo' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Tipo de resguardo" hint="vacío = solo stock, sin checks de preservación">
              <CreatableSelect 
                value={form.tipoResguardo || ''} 
                onChange={set('tipoResguardo')} 
                options={catalogos.tiposResguardo}
                placeholder="Sin protocolo de preservación" 
                onAddOption={(v) => onAddCatalogo('tiposResguardo', v)} 
              />
            </Field>
            {form.tipoResguardo && (
              <Field label="Frecuencia de Preservación" required error={errors.frecuencia} name="frecuencia">
                <Select 
                  value={form.frecuencia || ''} 
                  onChange={(e) => set('frecuencia')(e.target.value)}
                  options={FRECUENCIAS.map((f) => f.nombre)} 
                  error={errors.frecuencia} 
                />
              </Field>
            )}
          </div>
        )}

        <Field label="Observaciones">
          <TextArea value={form.observaciones || ''} onChange={(e) => set('observaciones')(e.target.value)} />
        </Field>

        <div className="flex justify-end gap-3 border-t-2 border-slate-200 dark:border-slate-800 pt-4 mt-6">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>Cancelar</Button>
          <Button type="submit" variant="confirm" icon={Save} loading={submitting} disabled={submitting}>{submitting ? 'Guardando…' : 'Guardar cambios'}</Button>
        </div>
      </form>
    </Modal>
  );
}