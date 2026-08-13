import React, { useState, useEffect, useCallback } from 'react';
import { Gauge, Plus, Pencil, Trash2, RotateCcw, AlertTriangle, X } from 'lucide-react';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import EmptyState from '@/components/ui/EmptyState';
import { instrumentosService } from '@/lib/services/instrumentosService';

const EMPTY_FORM = { nombre: '', marca: '', modelo: '', numero_serie: '', numero_certificado: '', fecha_calibracion: '' };

function isVencida(fecha) {
  if (!fecha) return false;
  return new Date(fecha) < new Date(new Date().toDateString());
}

// Catálogo maestro de instrumentos de medición (Administración > Catálogos
// > Instrumentos). Fuente de verdad única para marca/modelo/serie/
// certificado/calibración — el Protocolo Digital autocompleta desde acá
// en vez de que cada protocolo lo escriba a mano y distinto.
export default function InstrumentosCatalogoManager({ showToast }) {
  const [instrumentos, setInstrumentos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showInactive, setShowInactive] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pendingDeactivate, setPendingDeactivate] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await instrumentosService.getAll({ includeInactive: true });
      setInstrumentos(data || []);
    } catch (err) {
      showToast?.(err.message || 'No se pudieron cargar los instrumentos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const visibleInstrumentos = showInactive ? instrumentos : instrumentos.filter((i) => i.activo);

  const startEdit = (inst) => {
    setEditingId(inst.id);
    setForm({
      nombre: inst.nombre || '',
      marca: inst.marca || '',
      modelo: inst.modelo || '',
      numero_serie: inst.numero_serie || '',
      numero_certificado: inst.numero_certificado || '',
      fecha_calibracion: inst.fecha_calibracion || '',
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.nombre.trim()) {
      showToast?.('El nombre del instrumento es obligatorio.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await instrumentosService.update(editingId, form);
        showToast?.('Instrumento actualizado.', 'success');
      } else {
        await instrumentosService.create(form);
        showToast?.('Instrumento agregado al catálogo.', 'success');
      }
      cancelEdit();
      await load();
    } catch (err) {
      showToast?.(err.message || 'No se pudo guardar el instrumento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!pendingDeactivate) return;
    try {
      await instrumentosService.deactivate(pendingDeactivate.id);
      showToast?.('Instrumento dado de baja.', 'success');
      setPendingDeactivate(null);
      await load();
    } catch (err) {
      showToast?.(err.message || 'No se pudo dar de baja el instrumento.', 'error');
    }
  };

  const handleReactivate = async (inst) => {
    try {
      await instrumentosService.update(inst.id, { activo: true });
      showToast?.('Instrumento reactivado.', 'success');
      await load();
    } catch (err) {
      showToast?.(err.message || 'No se pudo reactivar el instrumento.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center gap-2.5 mb-4">
          <Gauge size={18} className="text-blue-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wide">
            {editingId ? 'Editar instrumento' : 'Agregar instrumento'}
          </h3>
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Field label="Nombre / Tipo" required>
            <TextInput value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Megger, Multitester..." />
          </Field>
          <Field label="Marca">
            <TextInput value={form.marca} onChange={(e) => setForm({ ...form, marca: e.target.value })} />
          </Field>
          <Field label="Modelo">
            <TextInput value={form.modelo} onChange={(e) => setForm({ ...form, modelo: e.target.value })} />
          </Field>
          <Field label="Número de serie">
            <TextInput value={form.numero_serie} onChange={(e) => setForm({ ...form, numero_serie: e.target.value })} />
          </Field>
          <Field label="Número de certificado">
            <TextInput value={form.numero_certificado} onChange={(e) => setForm({ ...form, numero_certificado: e.target.value })} />
          </Field>
          <Field label="Fecha de calibración (vencimiento)">
            <TextInput type="date" value={form.fecha_calibracion} onChange={(e) => setForm({ ...form, fecha_calibracion: e.target.value })} />
          </Field>
          <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 pt-1">
            <Button type="submit" icon={editingId ? Pencil : Plus} disabled={saving}>
              {saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Agregar al catálogo'}
            </Button>
            {editingId && (
              <Button type="button" variant="ghost" icon={X} onClick={cancelEdit} disabled={saving}>
                Cancelar
              </Button>
            )}
          </div>
        </form>
      </Card>

      <Card>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wide">
            Instrumentos registrados ({visibleInstrumentos.length})
          </h3>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 cursor-pointer select-none">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="cursor-pointer" />
            Mostrar dados de baja
          </label>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">Cargando...</p>
        ) : visibleInstrumentos.length === 0 ? (
          <EmptyState icon={Gauge} title="Sin instrumentos registrados" subtitle="Agrega el primero con el formulario de arriba." />
        ) : (
          <div className="space-y-2">
            {visibleInstrumentos.map((inst) => {
              const vencida = isVencida(inst.fecha_calibracion);
              return (
                <div
                  key={inst.id}
                  className={`flex flex-wrap items-center gap-3 rounded-xl border-2 p-3 ${
                    !inst.activo
                      ? 'border-slate-200 dark:border-slate-800 opacity-50'
                      : vencida
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {inst.nombre}
                      {!inst.activo && <span className="ml-2 text-[10px] font-bold uppercase text-slate-400">(De baja)</span>}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {[inst.marca, inst.modelo].filter(Boolean).join(' · ') || 'Sin marca/modelo'}
                      {inst.numero_serie && ` · Serie ${inst.numero_serie}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    {vencida && inst.activo && (
                      <span className="flex items-center gap-1 rounded-full border border-rose-300 dark:border-rose-800 bg-rose-100 dark:bg-rose-950/40 px-2.5 py-1 text-rose-700 dark:text-rose-400">
                        <AlertTriangle size={12} /> Calibración vencida
                      </span>
                    )}
                    <span className="text-slate-500 dark:text-slate-400">
                      {inst.fecha_calibracion ? `Vence ${inst.fecha_calibracion}` : 'Sin fecha de calibración'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => startEdit(inst)} className="p-1.5 rounded-lg text-slate-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer" title="Editar">
                      <Pencil size={14} />
                    </button>
                    {inst.activo ? (
                      <button type="button" onClick={() => setPendingDeactivate(inst)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer" title="Dar de baja">
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      <button type="button" onClick={() => handleReactivate(inst)} className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer" title="Reactivar">
                        <RotateCcw size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(pendingDeactivate)}
        tone="danger"
        title="Dar de baja instrumento"
        description={`"${pendingDeactivate?.nombre}" dejará de aparecer como opción para protocolos nuevos. Los protocolos ya generados con este instrumento no se ven afectados.`}
        confirmLabel="Dar de baja"
        onConfirm={handleDeactivate}
        onCancel={() => setPendingDeactivate(null)}
      />
    </div>
  );
}
