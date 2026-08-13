import React from 'react';
import { ArrowLeft, CheckCircle2, RotateCcw } from 'lucide-react';
import Button from '@/components/ui/Button';
import ConfidenceInput from './ConfidenceInput';
import DetectedLineTable from './DetectedLineTable';
import AssistantWarningsPanel from './AssistantWarningsPanel';

export default function RecepcionAssistantReviewStep({ draft, setDraft, onBack, onUseDraft }) {
  const header = draft.header || {};
  const conf = draft.headerConfidence || {};
  const updateHeader = (field, value) => setDraft((prev) => ({ ...prev, header: { ...prev.header, [field]: value.toUpperCase() } }));
  const finalDraft = {
    header: {
      guia: header.guia || '',
      ordenCompra: header.ordenCompra || '',
      proveedor: header.proveedor || '',
      proyecto: header.proyecto || '',
      observaciones: header.fecha ? `Fecha detectada en guía: ${header.fecha}` : '',
    },
    lineas: (draft.lineas || []).map((linea) => ({
      descripcion: linea.descripcion || '',
      proveedor: '',
      tag: linea.tag || '',
      itemCode: linea.itemCode || '',
      cantidad: Number(linea.cantidad) || 1,
      unidad: linea.unidad || 'UN',
      tipoControl: linea.tipoControl === 'individual' ? 'individual' : 'cantidad',
      unidades: linea.tipoControl === 'individual' ? (linea.unidades || []) : [],
      requierePreservacion: null,
      tipoResguardo: '',
      frecuencia: '',
      observaciones: '',
    })),
  };

  return (
    <div className="space-y-5">
      <AssistantWarningsPanel warnings={draft.warnings || []} />
      <div className="rounded-2xl border-2 border-slate-200 p-4 dark:border-slate-800">
        <p className="mb-3 text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">Cabecera detectada</p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <ConfidenceInput label="Proveedor" value={header.proveedor} confidence={conf.proveedor} onChange={(v) => updateHeader('proveedor', v)} />
          <ConfidenceInput label="N° Guía" value={header.guia} confidence={conf.guia} onChange={(v) => updateHeader('guia', v)} />
          <ConfidenceInput label="Orden de compra" value={header.ordenCompra} confidence={conf.ordenCompra} onChange={(v) => updateHeader('ordenCompra', v)} />
          <ConfidenceInput label="Proyecto" value={header.proyecto} confidence={conf.proyecto} onChange={(v) => updateHeader('proyecto', v)} />
          <ConfidenceInput label="Fecha detectada" value={header.fecha} confidence={conf.fecha} onChange={(v) => updateHeader('fecha', v)} />
        </div>
      </div>
      <DetectedLineTable lineas={draft.lineas || []} onChange={(lineas) => setDraft((prev) => ({ ...prev, lineas }))} />
      <div className="flex flex-col-reverse gap-2 border-t-2 border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:justify-between">
        <Button type="button" variant="secondary" icon={ArrowLeft} onClick={onBack}>Volver a subir archivo</Button>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="ghost" icon={RotateCcw} onClick={onBack}>Analizar otro archivo</Button>
          <Button type="button" variant="confirm" icon={CheckCircle2} onClick={() => onUseDraft(finalDraft)}>Usar en nueva recepción</Button>
        </div>
      </div>
    </div>
  );
}
