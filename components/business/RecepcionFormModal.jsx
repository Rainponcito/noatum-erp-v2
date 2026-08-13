import React, { useState, useMemo } from 'react';
import { PackagePlus, ArrowDownToLine, Save, ShieldCheck, ShieldOff, ClipboardCheck } from 'lucide-react';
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
import { FRECUENCIAS } from '@/lib/constants';
import { nextCodigoNoatum } from '@/lib/helpers';
import { focusFirstError } from '@/lib/formFocus';
import LiveLocationBadge from '@/components/business/LiveLocationBadge';

export default function RecepcionFormModal({ open, onClose, onSave, items = [], catalogos, onAddCatalogo, today, showToast }) {
  const blankNew = {
    descripcion: '', proveedor: '', tag: '', itemCode: '', cantidad: '', unidad: 'UN',
    ubicacion: '', custodia: '', tipoResguardo: '', frecuencia: '',
    ordenCompra: '', guia: '', responsable: '', observaciones: '',
  };

  const [mode, setMode] = useState('new'); // 'new' | 'existing'
  const [existingId, setExistingId] = useState('');
  const [form, setForm] = useState(blankNew);
  const [photos, setPhotos] = useState([]);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  // null = todavía sin responder — la pregunta es obligatoria, no tiene
  // un valor por defecto que se pueda dejar pasar sin decidir.
  const [requierePreservacion, setRequierePreservacion] = useState(null);

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setMode('new');
      setExistingId('');
      setForm(blankNew);
      setPhotos([]);
      setErrors({});
      setRequierePreservacion(null);
    }
  }

  const set = (k) => (v) => {
    const finalVal = (typeof v === 'string') ? v.toUpperCase() : v;
    setForm((f) => ({ ...f, [k]: finalVal }));
  };
  const existingItem = items.find((it) => it.id === existingId);

  const isDirty = photos.length > 0 || Boolean(existingId) || mode === 'existing' || requierePreservacion !== null ||
    Object.entries(form).some(([k, v]) => v !== blankNew[k]);

  const autoCode = useMemo(() => {
    if (mode !== 'new') return null;
    return nextCodigoNoatum(items);
  }, [mode, items]);

  function validate() {
    const e = {};
    if (mode === 'existing' && !existingId) e.existingId = 'Busca y selecciona el ítem que estás recibiendo';
    if (mode === 'new') {
      if (!form.descripcion.trim()) e.descripcion = 'La descripción es obligatoria';
      if (!form.proveedor) e.proveedor = 'Selecciona o agrega un proveedor';
      if (!form.unidad) e.unidad = 'Selecciona una unidad';
      if (!form.ubicacion) e.ubicacion = 'Selecciona o agrega una ubicación';
      if (!form.custodia) e.custodia = 'Selecciona o agrega una custodia';
      if (requierePreservacion === null) e.requierePreservacion = 'Indica si este material requiere preservación';
      if (requierePreservacion === true && !form.tipoResguardo) e.tipoResguardo = 'Selecciona el tipo de resguardo';
      if (requierePreservacion === true && form.tipoResguardo && !form.frecuencia) e.frecuencia = 'Selecciona la frecuencia del protocolo';
    }
    const c = Number(form.cantidad);
    if (!c || c <= 0) e.cantidad = 'Ingresa una cantidad positiva';
    if (!form.responsable) e.responsable = 'Selecciona o agrega un responsable';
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
      await onSave({
        mode,
        existingId,
        form: { ...form, cantidad: Number(form.cantidad) },
        photos,
        fecha: today,
        requierePreservacion: mode === 'new' ? requierePreservacion : null,
      });
      // addRecepcion (useMovimientos) nunca rechaza la promesa: cualquier
      // falla la resuelve internamente encolándola offline y avisando por
      // Toast — por eso acá "terminó" siempre significa que corresponde
      // cerrar, nunca hace falta un catch para decidir si cerrar o no.
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} wide isDirty={isDirty} title="Registrar Recepción de Material" subtitle="Registra ingresos al stock o ingresa un nuevo ítem clasificado.">
      <form onSubmit={handleSubmit} className="space-y-4 font-sans">
        <LiveLocationBadge showToast={showToast} />
        {/* Toggle Mode optimizado, sin transiciones lentas */}
        <div className="flex gap-2 rounded-lg bg-slate-200 dark:bg-slate-900 p-1 border border-slate-300 dark:border-slate-700">
          <button 
            type="button" 
            onClick={() => setMode('new')}
            className={`flex-grow rounded-md px-4 py-2 text-xs font-bold cursor-pointer flex items-center justify-center gap-2 ${
              mode === 'new' 
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' 
                : 'text-slate-600 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <PackagePlus size={16} />
            <span>Material nuevo (Clasificar)</span>
          </button>
          <button 
            type="button" 
            onClick={() => setMode('existing')}
            className={`flex-grow rounded-md px-4 py-2 text-xs font-bold cursor-pointer flex items-center justify-center gap-2 ${
              mode === 'existing' 
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' 
                : 'text-slate-600 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <ArrowDownToLine size={16} />
            <span>Reposición (Material Existente)</span>
          </button>
        </div>

        {mode === 'existing' ? (
          <div className="space-y-4">
            <Field label="Ítem que se recibe" required error={errors.existingId} name="existingId">
              <ItemPicker items={items} value={existingId} onChange={setExistingId} autoFocus />
            </Field>
            {existingItem && (
              <div className="rounded-lg border-2 border-slate-300 dark:border-slate-700 p-3 bg-slate-50 dark:bg-slate-950 text-sm text-slate-800 dark:text-slate-300 space-y-1">
                <p><strong>Descripción:</strong> {existingItem.descripcion}</p>
                <p><strong>Ubicación Actual:</strong> {existingItem.ubicacion}</p>
                <p><strong>Unidad:</strong> {existingItem.unidad}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Código Auto-generado Noatum" hint="se asignará automáticamente al guardar">
              <TextInput value={autoCode || ''} readOnly className="bg-slate-100 dark:bg-slate-950 font-mono text-slate-600 dark:text-slate-400 cursor-not-allowed select-all font-bold" />
            </Field>
            
            <Field label="Descripción del Material" required error={errors.descripcion} name="descripcion">
              <TextInput autoFocus value={form.descripcion} onChange={(e) => set('descripcion')(e.target.value)} error={errors.descripcion}
                placeholder="Ej: Rodamiento SKF 6205-2RS" />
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
              <Field label="TAG"><TextInput value={form.tag} onChange={(e) => set('tag')(e.target.value)} placeholder="Opcional" /></Field>
              <Field label="Item Code"><TextInput value={form.itemCode} onChange={(e) => set('itemCode')(e.target.value)} placeholder="Opcional" /></Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Ubicación en Bodega" required error={errors.ubicacion} name="ubicacion">
                <CreatableSelect 
                  value={form.ubicacion} 
                  onChange={set('ubicacion')} 
                  options={catalogos.ubicaciones}
                  placeholder="Seleccionar…" 
                  error={errors.ubicacion} 
                  onAddOption={(v) => onAddCatalogo('ubicaciones', v)} 
                />
              </Field>
              <Field label="Custodia / Dueño" required error={errors.custodia} name="custodia">
                <CreatableSelect 
                  value={form.custodia} 
                  onChange={set('custodia')} 
                  options={catalogos.custodios}
                  placeholder="Seleccionar…" 
                  error={errors.custodia} 
                  onAddOption={(v) => onAddCatalogo('custodios', v)} 
                />
              </Field>
            </div>

            <Field label="¿Este material requiere preservación?" required error={errors.requierePreservacion} name="requierePreservacion">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setRequierePreservacion(true)}
                  className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-sm font-bold transition-colors cursor-pointer min-h-[44px] ${
                    requierePreservacion === true
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <ShieldCheck size={18} /> Sí
                </button>
                <button
                  type="button"
                  onClick={() => { setRequierePreservacion(false); set('tipoResguardo')(''); set('frecuencia')(''); }}
                  className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-sm font-bold transition-colors cursor-pointer min-h-[44px] ${
                    requierePreservacion === false
                      ? 'border-slate-500 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <ShieldOff size={18} /> No
                </button>
                <button
                  type="button"
                  onClick={() => { setRequierePreservacion('CONTROL_INVENTARIO'); set('tipoResguardo')(''); set('frecuencia')(''); }}
                  className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-sm font-bold transition-colors cursor-pointer min-h-[44px] ${
                    requierePreservacion === 'CONTROL_INVENTARIO'
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <ClipboardCheck size={18} /> Control de inventario
                </button>
              </div>
            </Field>

            {requierePreservacion === true && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fade-in">
                <Field label="Tipo de resguardo" required error={errors.tipoResguardo} name="tipoResguardo">
                  <CreatableSelect
                    value={form.tipoResguardo}
                    onChange={set('tipoResguardo')}
                    options={catalogos.tiposResguardo}
                    placeholder="Seleccionar…"
                    error={errors.tipoResguardo}
                    onAddOption={(v) => onAddCatalogo('tiposResguardo', v)}
                  />
                </Field>
                <Field label="Frecuencia de checks" required error={errors.frecuencia} name="frecuencia">
                  <Select
                    value={form.frecuencia}
                    onChange={(e) => set('frecuencia')(e.target.value)}
                    options={FRECUENCIAS.map((f) => f.nombre)}
                    error={errors.frecuencia}
                  />
                </Field>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t-2 border-slate-200 dark:border-slate-800 pt-4">
          <Field label="Cantidad a recibir" required error={errors.cantidad} name="cantidad">
            <TextInput type="number" min="1" step="1" value={form.cantidad} onChange={(e) => set('cantidad')(e.target.value)} error={errors.cantidad} placeholder="Ej: 10" />
          </Field>
          <Field label="Responsable del Ingreso" required error={errors.responsable} name="responsable">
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
          <Field label="N° Guía de despacho"><TextInput value={form.guia} onChange={(e) => set('guia')(e.target.value)} placeholder="Ej: 104593" /></Field>
          <Field label="Orden de compra"><TextInput value={form.ordenCompra} onChange={(e) => set('ordenCompra')(e.target.value)} placeholder="Ej: OC-8933" /></Field>
        </div>

        <Field label="Observaciones">
          <TextArea value={form.observaciones} onChange={(e) => set('observaciones')(e.target.value)} placeholder="Estado del embalaje, novedades, marcas de embalaje…" />
        </Field>

        <Field label="Evidencia fotográfica (Recepción)">
          <PhotoCapture photos={photos} onChange={setPhotos} />
        </Field>

        <div className="flex justify-end gap-3 border-t-2 border-slate-200 dark:border-slate-800 pt-4 mt-6">
          <BackButton onBack={onClose} isDirty={isDirty} label="Atrás" />
          <Button type="submit" variant="confirm" icon={Save} loading={submitting} disabled={submitting}>{submitting ? 'Guardando…' : 'Registrar recepción'}</Button>
        </div>
      </form>
    </Modal>
  );
}
