import React, { useState } from 'react';
import Modal from '@/components/ui/Modal';
import RecepcionAssistantUploadStep from './RecepcionAssistantUploadStep';
import RecepcionAssistantReviewStep from './RecepcionAssistantReviewStep';

function readField(obj, key) {
  const field = obj?.[key];
  if (field && typeof field === 'object' && 'value' in field) return { value: field.value ?? '', confidence: Number(field.confidence || 0) };
  return { value: field ?? '', confidence: 0 };
}

function normalizeResponse(data) {
  const header = data.header || {};
  const headerFields = ['proveedor', 'guia', 'ordenCompra', 'proyecto', 'fecha'];
  const normalizedHeader = {};
  const headerConfidence = {};
  for (const key of headerFields) {
    const read = readField(header, key);
    normalizedHeader[key] = String(read.value || '').toUpperCase();
    headerConfidence[key] = read.confidence;
  }
  const lineas = (data.lineas || []).map((linea) => {
    const descripcion = readField(linea, 'descripcion');
    const tag = readField(linea, 'tag');
    const itemCode = readField(linea, 'itemCode');
    const cantidad = readField(linea, 'cantidad');
    const unidad = readField(linea, 'unidad');
    const tipo = linea.tipoControlSugerido?.value || linea.tipoControl || 'cantidad';
    return {
      descripcion: String(descripcion.value || '').toUpperCase(),
      tag: String(tag.value || '').toUpperCase(),
      itemCode: String(itemCode.value || '').toUpperCase(),
      cantidad: Number(cantidad.value) || 1,
      unidad: String(unidad.value || 'UN').toUpperCase(),
      tipoControl: tipo === 'individual' ? 'individual' : 'cantidad',
      unidades: (linea.unidades || []).map((u) => ({
        tag: String(u.tag || '').toUpperCase(),
        itemCode: String(u.itemCode || '').toUpperCase(),
        descripcion: String(u.descripcion || '').toUpperCase(),
      })),
      confidence: {
        descripcion: descripcion.confidence,
        tag: tag.confidence,
        itemCode: itemCode.confidence,
        cantidad: cantidad.confidence,
        unidad: unidad.confidence,
        tipoControl: Number(linea.tipoControlSugerido?.confidence || 0),
      },
    };
  });
  return { header: normalizedHeader, headerConfidence, lineas, warnings: data.warnings || [], confidence: Number(data.confidence || 0) };
}

export default function RecepcionAssistantModal({ open, onClose, onUseDraft }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(null);

  async function analyze() {
    if (!file || loading) return;
    setLoading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/recepciones/asistente/analizar-guia', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo analizar la guía.');
      setDraft(normalizeResponse(data));
    } catch (err) {
      setError(err.message || 'No se pudo analizar la guía.');
    } finally {
      setLoading(false);
    }
  }

  function resetUpload() {
    setDraft(null);
    setError('');
  }

  return (
    <Modal open={open} onClose={onClose} title="Asistente IA de Recepción" subtitle="Escanea guías, detecta materiales y prepara una recepción editable." size="xxl" isDirty={!!draft}>
      {draft ? (
        <RecepcionAssistantReviewStep draft={draft} setDraft={setDraft} onBack={resetUpload} onUseDraft={onUseDraft} />
      ) : (
        <RecepcionAssistantUploadStep file={file} setFile={setFile} onAnalyze={analyze} loading={loading} error={error} />
      )}
    </Modal>
  );
}
