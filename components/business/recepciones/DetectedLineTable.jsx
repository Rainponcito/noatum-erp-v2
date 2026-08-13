import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';
import Select from '@/components/ui/Select';
import ConfidenceInput, { confidenceLevel } from './ConfidenceInput';

const blankUnidad = () => ({ tag: '', itemCode: '', descripcion: '' });
const blankLinea = () => ({ descripcion: '', tag: '', itemCode: '', cantidad: 1, unidad: 'UN', tipoControl: 'cantidad', unidades: [], confidence: {} });

export default function DetectedLineTable({ lineas, onChange }) {
  const updateLinea = (idx, patch) => {
    onChange(lineas.map((linea, i) => (i === idx ? { ...linea, ...patch } : linea)));
  };
  const removeLinea = (idx) => onChange(lineas.filter((_, i) => i !== idx));
  const addLinea = () => onChange([...lineas, blankLinea()]);
  const updateUnidad = (lineaIdx, unidadIdx, patch) => {
    const linea = lineas[lineaIdx];
    const unidades = [...(linea.unidades || [])];
    unidades[unidadIdx] = { ...(unidades[unidadIdx] || blankUnidad()), ...patch };
    updateLinea(lineaIdx, { unidades });
  };
  const addUnidad = (lineaIdx) => {
    const linea = lineas[lineaIdx];
    updateLinea(lineaIdx, { unidades: [...(linea.unidades || []), blankUnidad()], tipoControl: 'individual', cantidad: Math.max(Number(linea.cantidad) || 0, (linea.unidades || []).length + 1) });
  };
  const removeUnidad = (lineaIdx, unidadIdx) => {
    const linea = lineas[lineaIdx];
    updateLinea(lineaIdx, { unidades: (linea.unidades || []).filter((_, i) => i !== unidadIdx) });
  };

  return (
    <div className="space-y-3">
      {lineas.map((linea, idx) => {
        const conf = linea.confidence || {};
        const tipoLevel = confidenceLevel(conf.tipoControl);
        return (
          <div key={idx} className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950/40">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">Línea detectada {idx + 1}</p>
                <p className={`text-[11px] font-bold ${tipoLevel.className}`}>Tipo sugerido: {linea.tipoControl === 'individual' ? 'Individual' : 'Cantidad'} · confianza {tipoLevel.label}</p>
              </div>
              <button type="button" onClick={() => removeLinea(idx)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30">
                <Trash2 size={16} />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              <ConfidenceInput label="Descripción" value={linea.descripcion} confidence={conf.descripcion} onChange={(v) => updateLinea(idx, { descripcion: v.toUpperCase() })} />
              <ConfidenceInput label="TAG" value={linea.tag} confidence={conf.tag} onChange={(v) => updateLinea(idx, { tag: v.toUpperCase() })} />
              <ConfidenceInput label="Item Code" value={linea.itemCode} confidence={conf.itemCode} onChange={(v) => updateLinea(idx, { itemCode: v.toUpperCase() })} />
              <ConfidenceInput label="Cantidad" type="number" value={linea.cantidad} confidence={conf.cantidad} onChange={(v) => updateLinea(idx, { cantidad: v })} />
              <ConfidenceInput label="Unidad" value={linea.unidad} confidence={conf.unidad} onChange={(v) => updateLinea(idx, { unidad: v.toUpperCase() })} />
              <Field label="Tipo de control">
                <Select value={linea.tipoControl} onChange={(e) => updateLinea(idx, { tipoControl: e.target.value })} options={['cantidad', 'individual']} />
              </Field>
            </div>
            {linea.tipoControl === 'individual' && (
              <div className="mt-4 space-y-2 rounded-xl border border-blue-100 bg-blue-50/50 p-3 dark:border-blue-900/50 dark:bg-blue-950/10">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-blue-700 dark:text-blue-300">Unidades individuales</p>
                  <Button type="button" size="sm" variant="secondary" icon={Plus} onClick={() => addUnidad(idx)}>Agregar unidad</Button>
                </div>
                {(linea.unidades || []).map((unidad, unidadIdx) => (
                  <div key={unidadIdx} className="grid grid-cols-1 gap-2 rounded-lg bg-white p-2 dark:bg-slate-950 md:grid-cols-[72px_1fr_1fr_1.4fr_auto]">
                    <div className="flex items-center text-xs font-black text-blue-700 dark:text-blue-300">Unidad {unidadIdx + 1}</div>
                    <TextInput value={unidad.tag} onChange={(e) => updateUnidad(idx, unidadIdx, { tag: e.target.value.toUpperCase() })} placeholder="TAG" />
                    <TextInput value={unidad.itemCode} onChange={(e) => updateUnidad(idx, unidadIdx, { itemCode: e.target.value.toUpperCase() })} placeholder="Item Code" />
                    <TextInput value={unidad.descripcion} onChange={(e) => updateUnidad(idx, unidadIdx, { descripcion: e.target.value.toUpperCase() })} placeholder="Descripción opcional" />
                    <button type="button" onClick={() => removeUnidad(idx, unidadIdx)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <Button type="button" variant="secondary" icon={Plus} onClick={addLinea} className="w-full">Agregar línea</Button>
    </div>
  );
}
