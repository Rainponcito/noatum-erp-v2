import React, { useState, useRef } from 'react';
import { Save, ShieldCheck, ShieldOff, Plus, Copy, Trash2, ClipboardPaste, Eraser, ClipboardCheck, Clock } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';
import Select from '@/components/ui/Select';
import CreatableSelect from '@/components/ui/CreatableSelect';
import TextArea from '@/components/ui/TextArea';
import Button from '@/components/ui/Button';
import BackButton from '@/components/ui/BackButton';
import Card from '@/components/ui/Card';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import PhotoCapture from '@/components/ui/PhotoCapture';
import { FRECUENCIAS } from '@/lib/constants';
import { focusFirstError } from '@/lib/formFocus';
import { recepcionesService } from '@/lib/services/recepcionesService';
import LiveLocationBadge from '@/components/business/LiveLocationBadge';
import { ROLES } from '@/lib/permissions';

const blankLinea = () => ({
  descripcion: '', proveedor: '', tag: '', itemCode: '', cantidad: '', unidad: 'UN',
  ubicacion: '', custodia: '', tipoControl: 'cantidad',
  unidades: [], requierePreservacion: null, tipoResguardo: '', frecuencia: '', observaciones: '',
  fotos: [],
});

const blankHeader = { guia: '', ordenCompra: '', proveedor: '', proyecto: '', recibidoPor: '', observaciones: '', fecha: '' };

const normalizeInitialLineas = (lineas = []) => lineas.map((linea) => ({
  ...blankLinea(),
  ...linea,
  cantidad: linea.cantidad ? String(linea.cantidad) : '',
  tipoControl: linea.tipoControl === 'individual' ? 'individual' : 'cantidad',
  unidades: Array.isArray(linea.unidades) ? linea.unidades : [],
  fotos: Array.isArray(linea.fotos) ? linea.fotos : [],
  requierePreservacion: linea.requierePreservacion ?? null,
}));

const normalizeInitialData = (initialData) => ({
  header: {
    ...blankHeader,
    ...(initialData?.header || {}),
  },
  lineas: normalizeInitialLineas(initialData?.lineas || []),
});

const syncUnidades = (unidades, cantidad) => {
  const count = Math.max(0, Number(cantidad) || 0);
  return Array.from({ length: count }, (_, idx) => ({
    tag: unidades?.[idx]?.tag || '',
    itemCode: unidades?.[idx]?.itemCode || '',
    descripcion: unidades?.[idx]?.descripcion || '',
  }));
};

const resolveUnidades = (linea) => syncUnidades(linea.unidades, linea.cantidad).map((unidad) => ({
  tag: unidad.tag || linea.tag || '',
  itemCode: unidad.itemCode || linea.itemCode || '',
  descripcion: unidad.descripcion || linea.descripcion || '',
}));

const parseExcelUnits = (text) => String(text || '')
  .split(/\r?\n/)
  .map((row) => row.split('\t').map((cell) => cell.trim().toUpperCase()))
  .filter((cols) => cols.some(Boolean))
  .map(([tag = '', itemCode = '', descripcion = '']) => ({ tag, itemCode, descripcion }));

// Recepción con líneas múltiples: un solo código de recepción (REC-000001,
// nuevo y separado del codigoNoatum de cada material) agrupa varios
// materiales distintos que llegaron juntos (misma guía/proveedor/fecha).
// Cada línea declara si es "individual" (se crea una unidad trazable por
// cada unidad física, ej. 3 motores → 3 materiales con su propio código)
// o "por cantidad" (un solo material con el saldo total, ej. 100 pernos —
// exactamente como funcionaba la recepción antes de este cambio). Ver
// supabase/migrations/2026_recepciones_lineas_unidades.sql.
export default function NuevaRecepcionModal({ open, onClose, onCreated, catalogos, onAddCatalogo, today, showToast, initialData, user }) {
  // La fecha de recepción queda fija en "hoy" a propósito para cualquier
  // rol (evita que alguien invente una fecha en una recepción real) —
  // Soporte es la única excepción, pensada para cargar historial real
  // (ej. materiales de Leach Pad) sin que todo quede con la fecha de
  // hoy. El servidor revalida esto igual (ver /api/recepciones POST):
  // el campo del navegador es solo para no mostrar algo que no sirve.
  const canEditFecha = user?.role === ROLES.SOPORTE;
  const initial = normalizeInitialData(initialData);
  const [header, setHeader] = useState(initial.header);
  const [lineas, setLineas] = useState(initial.lineas.length ? initial.lineas : [blankLinea()]);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [pasteTarget, setPasteTarget] = useState(null);
  const [pasteText, setPasteText] = useState('');

  // Identifica este intento de guardado ante el servidor — se mantiene
  // estable entre reintentos (ej. reapretar "Guardar" tras un timeout de
  // red) para que el backend pueda reconocer un reintento y devolver la
  // recepción ya creada en vez de duplicarla. Se renueva solo al abrir el
  // modal de nuevo (mismo bloque de reset de abajo).
  const requestIdRef = useRef(crypto.randomUUID());

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      const nextInitial = normalizeInitialData(initialData);
      setHeader(nextInitial.header);
      setLineas(nextInitial.lineas.length ? nextInitial.lineas : [blankLinea()]);
      setErrors({});
      setConfirmAction(null);
      setPasteTarget(null);
      setPasteText('');
      requestIdRef.current = crypto.randomUUID();
    }
  }

  const isDirty = Object.entries(header).some(([k, v]) => v !== blankHeader[k]) ||
    lineas.length > 1 ||
    Object.entries(lineas[0] || {}).some(([k, v]) => v !== blankLinea()[k]);

  const setHeaderField = (k) => (v) => {
    const finalVal = (typeof v === 'string') ? v.toUpperCase() : v;
    setHeader((h) => ({ ...h, [k]: finalVal }));
  };

  const updateLinea = (idx, field, value) => {
    const finalVal = (typeof value === 'string' && !['observaciones', 'tipoControl'].includes(field)) ? value.toUpperCase() : value;
    setLineas((prev) => prev.map((l, i) => {
      if (i !== idx) return l;
      const next = { ...l, [field]: finalVal };
      if (field === 'cantidad' && next.tipoControl === 'individual') {
        next.unidades = syncUnidades(l.unidades, finalVal);
      }
      if (field === 'tipoControl') {
        next.unidades = finalVal === 'individual' ? syncUnidades(l.unidades, l.cantidad) : [];
      }
      return next;
    }));
  };

  const updateUnidad = (lineaIdx, unidadIdx, field, value) => {
    const finalVal = typeof value === 'string' ? value.toUpperCase() : value;
    setLineas((prev) => prev.map((linea, idx) => {
      if (idx !== lineaIdx) return linea;
      const unidades = syncUnidades(linea.unidades, linea.cantidad);
      unidades[unidadIdx] = { ...unidades[unidadIdx], [field]: finalVal };
      return { ...linea, unidades };
    }));
  };

  const clearUnidad = (lineaIdx, unidadIdx) => {
    setLineas((prev) => prev.map((linea, idx) => {
      if (idx !== lineaIdx) return linea;
      const unidades = syncUnidades(linea.unidades, linea.cantidad);
      unidades[unidadIdx] = { tag: '', itemCode: '', descripcion: '' };
      return { ...linea, unidades };
    }));
  };

  const addLinea = () => setLineas((prev) => [...prev, blankLinea()]);

  const duplicateLinea = (idx) => setLineas((prev) => {
    // Las fotos NO se duplican: son evidencia física de la línea original,
    // no algo que tenga sentido heredar en un material distinto.
    const base = { ...prev[idx], unidades: syncUnidades([], prev[idx].cantidad), fotos: [] };
    return [...prev.slice(0, idx + 1), base, ...prev.slice(idx + 1)];
  });

  const removeLinea = (idx) => setLineas((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

  const applyUnitBulk = (lineaIdx, field, value) => {
    setLineas((prev) => prev.map((linea, idx) => {
      if (idx !== lineaIdx) return linea;
      const unidades = syncUnidades(linea.unidades, linea.cantidad).map((unidad) => ({ ...unidad, [field]: value }));
      return { ...linea, unidades };
    }));
  };

  const requestUnitBulk = (lineaIdx, field, value, label) => {
    const linea = lineas[lineaIdx];
    const unidades = syncUnidades(linea.unidades, linea.cantidad);
    const changesManualData = unidades.some((unidad) => unidad[field] && unidad[field] !== value);
    if (changesManualData) {
      setConfirmAction({ lineaIdx, field, value, label });
      return;
    }
    applyUnitBulk(lineaIdx, field, value);
  };

  const applyPastePreview = () => {
    const rows = parseExcelUnits(pasteText);
    if (!rows.length || pasteTarget === null) return;
    setLineas((prev) => prev.map((linea, idx) => {
      if (idx !== pasteTarget) return linea;
      const current = syncUnidades(linea.unidades, rows.length);
      return {
        ...linea,
        tipoControl: 'individual',
        cantidad: String(rows.length),
        unidades: rows.map((row, rowIdx) => ({
          tag: row.tag || current[rowIdx]?.tag || '',
          itemCode: row.itemCode || current[rowIdx]?.itemCode || '',
          descripcion: row.descripcion || current[rowIdx]?.descripcion || '',
        })),
      };
    }));
    setPasteTarget(null);
    setPasteText('');
  };

  function validate() {
    const e = {};
    if (!header.guia.trim()) e.guia = 'La guía es obligatoria';
    if (!header.recibidoPor.trim()) e.recibidoPor = 'Selecciona o agrega un responsable';
    lineas.forEach((l, idx) => {
      if (!l.descripcion.trim()) e[`descripcion_${idx}`] = 'La descripción es obligatoria';
      if (!l.proveedor && !header.proveedor) e[`proveedor_${idx}`] = 'Selecciona un proveedor (de la línea o de la cabecera)';
      if (!l.unidad) e[`unidad_${idx}`] = 'Selecciona una unidad';
      if (!l.ubicacion) e[`ubicacion_${idx}`] = 'Selecciona o agrega una ubicación';
      if (!l.custodia) e[`custodia_${idx}`] = 'Selecciona o agrega una custodia';
      const c = Number(l.cantidad);
      if (!c || c <= 0) e[`cantidad_${idx}`] = 'Ingresa una cantidad positiva';
      if (l.tipoControl === 'individual' && c > 1) {
        const unidades = resolveUnidades(l);
        unidades.forEach((u, unidadIdx) => {
          if (!u.tag && !u.itemCode) e[`unidad_${idx}_${unidadIdx}`] = `Unidad ${unidadIdx + 1}: ingresa TAG o Item Code, o define un valor general en la línea`;
        });
      }
      if (l.requierePreservacion === null) e[`requierePreservacion_${idx}`] = 'Indica si requiere preservación';
      if (l.requierePreservacion === true && !l.tipoResguardo) e[`tipoResguardo_${idx}`] = 'Selecciona el tipo de resguardo';
      if (l.requierePreservacion === true && l.tipoResguardo && !l.frecuencia) e[`frecuencia_${idx}`] = 'Selecciona la frecuencia';
    });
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
    // A diferencia de la recepción simple (RecepcionFormModal → useMovimientos),
    // esta recepción con líneas/unidades corre en una función atómica del
    // servidor (numeración y validaciones cruzadas incluidas) — todavía no
    // tiene una cola offline propia, así que se avisa explícitamente en vez
    // de fallar con un error de red genérico y confuso.
    if (!navigator.onLine) {
      showToast?.('Sin conexión: la recepción con varias líneas todavía necesita conexión activa. Usa "Registrar recepción" simple si necesitas guardar offline.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...header,
        fecha: (canEditFecha && header.fecha) ? header.fecha : today,
        lineas: lineas.map((l) => ({
          ...l,
          cantidad: Number(l.cantidad),
          unidades: l.tipoControl === 'individual' ? resolveUnidades(l) : [],
        })),
      };
      const result = await recepcionesService.crear(payload, requestIdRef.current);
      requestIdRef.current = crypto.randomUUID();
      const codigo = result.recepcion?.codigo || '';
      const totalItems = (result.items || []).length;
      showToast?.(`Recepción ${codigo} registrada correctamente\n${lineas.length} línea(s) · ${totalItems} material(es) creado(s)`);
      onCreated?.(result);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} wide isDirty={isDirty} title="Nueva Recepción" subtitle="Un solo código de recepción agrupa todos los materiales que llegaron juntos, aunque sean distintos entre sí.">
      <form onSubmit={handleSubmit} className="space-y-5 font-sans">
        <LiveLocationBadge showToast={showToast} />
        <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <p className="text-xs font-extrabold uppercase tracking-wide text-slate-450">Datos de la recepción</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="N° Guía" required error={errors.guia} name="guia">
              <TextInput autoFocus value={header.guia} onChange={(e) => setHeaderField('guia')(e.target.value)} error={errors.guia} placeholder="Ej: 104593" />
            </Field>
            <Field label="Orden de compra">
              <TextInput value={header.ordenCompra} onChange={(e) => setHeaderField('ordenCompra')(e.target.value)} placeholder="Ej: OC-8933" />
            </Field>
          </div>
          {canEditFecha && (
            <Field label="Fecha de recepción" hint="Solo Soporte puede cambiarla — pensado para cargar historial real, no para uso diario">
              <TextInput type="date" max={today} value={header.fecha || today} onChange={(e) => setHeaderField('fecha')(e.target.value)} />
            </Field>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Proveedor (por defecto de la recepción)" hint="cada línea puede tener otro proveedor si es necesario">
              <CreatableSelect value={header.proveedor} onChange={setHeaderField('proveedor')} options={catalogos.proveedores} placeholder="Seleccionar…" onAddOption={(v) => onAddCatalogo('proveedores', v)} />
            </Field>
            <Field label="Responsable de la recepción" required error={errors.recibidoPor} name="recibidoPor">
              <CreatableSelect value={header.recibidoPor} onChange={setHeaderField('recibidoPor')} options={catalogos.responsables} placeholder="Seleccionar…" error={errors.recibidoPor} onAddOption={(v) => onAddCatalogo('responsables', v)} />
            </Field>
          </div>
          <Field label="Proyecto">
            <TextInput value={header.proyecto} onChange={(e) => setHeaderField('proyecto')(e.target.value)} placeholder="Opcional" />
          </Field>
          <Field label="Observaciones generales">
            <TextArea value={header.observaciones} onChange={(e) => setHeaderField('observaciones')(e.target.value)} placeholder="Estado del embalaje, novedades…" />
          </Field>
        </div>

        <div className="space-y-4">
          <p className="text-xs font-extrabold uppercase tracking-wide text-slate-450">Materiales de esta recepción</p>
          {lineas.map((l, idx) => (
            <Card key={idx} padding="p-4" className="space-y-4 relative">
              <div className="flex items-center justify-between gap-2 border-b border-slate-150 dark:border-slate-800 pb-2">
                <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400">Línea {idx + 1}</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => duplicateLinea(idx)} title="Duplicar línea" className="p-1.5 rounded-lg text-slate-450 hover:bg-blue-500/10 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer">
                    <Copy size={14} />
                  </button>
                  {lineas.length > 1 && (
                    <button type="button" onClick={() => removeLinea(idx)} title="Eliminar línea" className="p-1.5 rounded-lg text-slate-450 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              <Field label="Descripción del Material" required error={errors[`descripcion_${idx}`]} name={`descripcion_${idx}`}>
                <TextInput value={l.descripcion} onChange={(e) => updateLinea(idx, 'descripcion', e.target.value)} error={errors[`descripcion_${idx}`]} placeholder="Ej: Motor eléctrico" />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Proveedor" error={errors[`proveedor_${idx}`]} name={`proveedor_${idx}`} hint={header.proveedor ? `vacío = usa "${header.proveedor}"` : undefined}>
                  <CreatableSelect value={l.proveedor} onChange={(v) => updateLinea(idx, 'proveedor', v)} options={catalogos.proveedores} placeholder={header.proveedor || 'Seleccionar…'} error={errors[`proveedor_${idx}`]} onAddOption={(v) => onAddCatalogo('proveedores', v)} />
                </Field>
                <Field label="Unidad" required error={errors[`unidad_${idx}`]} name={`unidad_${idx}`}>
                  {/* CreatableSelect (no Select cerrado): el asistente de IA puede
                      sugerir una unidad que no está en el catálogo — con un
                      Select cerrado ese valor no calza con ninguna <option> y el
                      campo se ve vacío sin avisar, aunque `l.unidad` no esté
                      realmente vacío. Acá el valor sugerido queda visible y
                      editable, igual que Proveedor/Ubicación/Custodia. */}
                  <CreatableSelect value={l.unidad} onChange={(v) => updateLinea(idx, 'unidad', v)} options={catalogos.unidades} placeholder="Seleccionar…" error={errors[`unidad_${idx}`]} onAddOption={(v) => onAddCatalogo('unidades', v)} />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="TAG"><TextInput value={l.tag} onChange={(e) => updateLinea(idx, 'tag', e.target.value)} placeholder="Opcional" /></Field>
                <Field label="Item Code"><TextInput value={l.itemCode} onChange={(e) => updateLinea(idx, 'itemCode', e.target.value)} placeholder="Opcional" /></Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Ubicación en Bodega" required error={errors[`ubicacion_${idx}`]} name={`ubicacion_${idx}`}>
                  <CreatableSelect value={l.ubicacion} onChange={(v) => updateLinea(idx, 'ubicacion', v)} options={catalogos.ubicaciones} placeholder="Seleccionar…" error={errors[`ubicacion_${idx}`]} onAddOption={(v) => onAddCatalogo('ubicaciones', v)} />
                </Field>
                <Field label="Custodia / Dueño" required error={errors[`custodia_${idx}`]} name={`custodia_${idx}`}>
                  <CreatableSelect value={l.custodia} onChange={(v) => updateLinea(idx, 'custodia', v)} options={catalogos.custodios} placeholder="Seleccionar…" error={errors[`custodia_${idx}`]} onAddOption={(v) => onAddCatalogo('custodios', v)} />
                </Field>
              </div>

              <Field label="Cantidad recibida" required error={errors[`cantidad_${idx}`]} name={`cantidad_${idx}`}>
                <TextInput type="number" min="1" step="1" value={l.cantidad} onChange={(e) => updateLinea(idx, 'cantidad', e.target.value)} error={errors[`cantidad_${idx}`]} placeholder="Ej: 3" />
              </Field>

              <Field label="Tipo de control">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <button type="button" onClick={() => updateLinea(idx, 'tipoControl', 'cantidad')}
                    className={`flex flex-col items-start gap-0.5 rounded-xl border-2 px-4 py-2.5 text-left transition-colors cursor-pointer min-h-[44px] ${
                      l.tipoControl === 'cantidad' ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Por cantidad</span>
                    <span className="text-[10px] text-slate-450">Un saldo numérico (ej. pernos, golillas)</span>
                  </button>
                  <button type="button" onClick={() => updateLinea(idx, 'tipoControl', 'individual')}
                    className={`flex flex-col items-start gap-0.5 rounded-xl border-2 px-4 py-2.5 text-left transition-colors cursor-pointer min-h-[44px] ${
                      l.tipoControl === 'individual' ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Individual</span>
                    <span className="text-[10px] text-slate-450">Cada unidad se elige al despachar (ej. motores)</span>
                  </button>
                </div>
                {l.tipoControl === 'individual' && Number(l.cantidad) > 1 && (
                  <p className="mt-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    Se crearán {Number(l.cantidad)} unidades trazables por separado, cada una con su propio código Noatum.
                  </p>
                )}
              </Field>

              {l.tipoControl === 'individual' && Number(l.cantidad) > 1 && (
                <div className="rounded-xl border-2 border-blue-100 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/10 p-3 space-y-3">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wide text-blue-700 dark:text-blue-300">Detalle de unidades</p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Los campos vacíos heredan descripción, TAG e Item Code generales de la línea. Cada unidad debe terminar con TAG o Item Code efectivo.</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="secondary" icon={Copy} disabled={!l.descripcion} onClick={() => requestUnitBulk(idx, 'descripcion', l.descripcion || '', 'copiar la descripción general a todas las unidades')}>Copiar descripción general a todas</Button>
                    <Button type="button" size="sm" variant="secondary" icon={Copy} disabled={!l.itemCode} onClick={() => requestUnitBulk(idx, 'itemCode', l.itemCode || '', 'copiar el Item Code general a todas las unidades')}>Copiar Item Code general a todas</Button>
                    <Button type="button" size="sm" variant="secondary" icon={Copy} disabled={!l.tag} onClick={() => requestUnitBulk(idx, 'tag', l.tag || '', 'copiar el TAG general a todas las unidades')}>Copiar TAG general a todas</Button>
                    <Button type="button" size="sm" variant="ghost" icon={Eraser} onClick={() => requestUnitBulk(idx, 'tag', '', 'limpiar el TAG de todas las unidades')}>Limpiar TAG de todas</Button>
                    <Button type="button" size="sm" variant="ghost" icon={Eraser} onClick={() => requestUnitBulk(idx, 'itemCode', '', 'limpiar el Item Code de todas las unidades')}>Limpiar Item Code de todas</Button>
                    <Button type="button" size="sm" variant="ghost" icon={Eraser} onClick={() => requestUnitBulk(idx, 'descripcion', '', 'limpiar la descripción de todas las unidades')}>Limpiar descripción de todas</Button>
                    <Button type="button" size="sm" variant="quick" icon={ClipboardPaste} onClick={() => { setPasteTarget(idx); setPasteText(''); }}>Pegar desde Excel</Button>
                  </div>

                  {pasteTarget === idx && (
                    <div className="rounded-xl border border-blue-200 bg-white p-3 dark:border-blue-900/60 dark:bg-slate-950">
                      <Field label="Pegar desde Excel" hint="TAG | Item Code | Descripción">
                        <TextArea value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={'CANALETA-B01\tIC-100\tCANALETA 100X50\nCANALETA-C10\tIC-100\tCANALETA 100X50'} />
                      </Field>
                      {parseExcelUnits(pasteText).length > 0 && (
                        <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-100 text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                              <tr><th className="px-2 py-1">#</th><th className="px-2 py-1">TAG</th><th className="px-2 py-1">Item Code</th><th className="px-2 py-1">Descripción</th></tr>
                            </thead>
                            <tbody>
                              {parseExcelUnits(pasteText).map((row, rowIdx) => (
                                <tr key={rowIdx} className="border-t border-slate-100 dark:border-slate-800"><td className="px-2 py-1 font-mono">{rowIdx + 1}</td><td className="px-2 py-1 font-mono">{row.tag || '—'}</td><td className="px-2 py-1 font-mono">{row.itemCode || '—'}</td><td className="px-2 py-1">{row.descripcion || '—'}</td></tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <div className="mt-3 flex justify-end gap-2">
                        <Button type="button" size="sm" variant="ghost" onClick={() => { setPasteTarget(null); setPasteText(''); }}>Cancelar</Button>
                        <Button type="button" size="sm" variant="confirm" onClick={applyPastePreview} disabled={parseExcelUnits(pasteText).length === 0}>Aplicar {parseExcelUnits(pasteText).length || ''} unidad(es)</Button>
                      </div>
                    </div>
                  )}

                  <div className="hidden overflow-x-auto rounded-xl border border-blue-100 bg-white dark:border-blue-900/50 dark:bg-slate-950/40 md:block">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead className="bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                        <tr>
                          <th className="w-16 px-2 py-2 font-extrabold">N°</th>
                          <th className="px-2 py-2 font-extrabold">TAG</th>
                          <th className="px-2 py-2 font-extrabold">Item Code</th>
                          <th className="px-2 py-2 font-extrabold">Descripción</th>
                          <th className="w-24 px-2 py-2 font-extrabold">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {syncUnidades(l.unidades, l.cantidad).map((unidad, unidadIdx) => (
                          <tr key={unidadIdx} className="border-t border-blue-100 dark:border-blue-900/40">
                            <td className="px-2 py-2 font-mono font-black text-blue-700 dark:text-blue-300">{unidadIdx + 1}</td>
                            <td className="px-2 py-2"><TextInput value={unidad.tag} onChange={(e) => updateUnidad(idx, unidadIdx, 'tag', e.target.value)} error={errors[`unidad_${idx}_${unidadIdx}`]} placeholder={l.tag ? `Hereda ${l.tag}` : 'Opcional'} /></td>
                            <td className="px-2 py-2"><TextInput value={unidad.itemCode} onChange={(e) => updateUnidad(idx, unidadIdx, 'itemCode', e.target.value)} error={errors[`unidad_${idx}_${unidadIdx}`]} placeholder={l.itemCode ? `Hereda ${l.itemCode}` : 'Opcional'} /></td>
                            <td className="px-2 py-2"><TextInput value={unidad.descripcion} onChange={(e) => updateUnidad(idx, unidadIdx, 'descripcion', e.target.value)} placeholder={l.descripcion ? `Hereda ${l.descripcion}` : 'Opcional'} /></td>
                            <td className="px-2 py-2"><button type="button" onClick={() => clearUnidad(idx, unidadIdx)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"><Trash2 size={15} /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-2 md:hidden">
                    {syncUnidades(l.unidades, l.cantidad).map((unidad, unidadIdx) => (
                      <div key={unidadIdx} className="rounded-lg border border-blue-100 bg-white/80 p-2 dark:border-blue-900/50 dark:bg-slate-950/40">
                        <div className="mb-2 flex items-center justify-between"><span className="text-xs font-black text-blue-700 dark:text-blue-300">Unidad {unidadIdx + 1}</span><button type="button" onClick={() => clearUnidad(idx, unidadIdx)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button></div>
                        <div className="space-y-2">
                          <TextInput value={unidad.tag} onChange={(e) => updateUnidad(idx, unidadIdx, 'tag', e.target.value)} error={errors[`unidad_${idx}_${unidadIdx}`]} placeholder={l.tag ? `TAG (hereda ${l.tag})` : 'TAG opcional'} />
                          <TextInput value={unidad.itemCode} onChange={(e) => updateUnidad(idx, unidadIdx, 'itemCode', e.target.value)} error={errors[`unidad_${idx}_${unidadIdx}`]} placeholder={l.itemCode ? `Item Code (hereda ${l.itemCode})` : 'Item Code opcional'} />
                          <TextInput value={unidad.descripcion} onChange={(e) => updateUnidad(idx, unidadIdx, 'descripcion', e.target.value)} placeholder={l.descripcion ? `Descripción (hereda ${l.descripcion})` : 'Descripción opcional'} />
                        </div>
                      </div>
                    ))}
                  </div>
                  {Object.entries(errors).some(([key]) => key.startsWith(`unidad_${idx}_`)) && <p className="text-xs font-bold text-rose-600 dark:text-rose-400">Revisa las unidades marcadas: cada una necesita TAG o Item Code efectivo.</p>}
                </div>
              )}

              <Field label="¿Este material requiere preservación?" required error={errors[`requierePreservacion_${idx}`]} name={`requierePreservacion_${idx}`}>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <button type="button" onClick={() => updateLinea(idx, 'requierePreservacion', true)}
                    className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer min-h-[44px] ${
                      l.requierePreservacion === true ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}>
                    <ShieldCheck size={16} /> Sí
                  </button>
                  <button type="button" onClick={() => { updateLinea(idx, 'requierePreservacion', false); updateLinea(idx, 'tipoResguardo', ''); updateLinea(idx, 'frecuencia', ''); }}
                    className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer min-h-[44px] ${
                      l.requierePreservacion === false ? 'border-slate-500 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}>
                    <ShieldOff size={16} /> No
                  </button>
                  <button type="button" onClick={() => { updateLinea(idx, 'requierePreservacion', 'CONTROL_INVENTARIO'); updateLinea(idx, 'tipoResguardo', ''); updateLinea(idx, 'frecuencia', ''); }}
                    className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer min-h-[44px] ${
                      l.requierePreservacion === 'CONTROL_INVENTARIO' ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}>
                    <ClipboardCheck size={16} /> Control de inventario
                  </button>
                  {/* Cubre el caso de cargar historial por lote (ej. Leach
                      Pad): en vez de forzar una clasificación material por
                      material acá, queda "Pendiente" y se clasifica después
                      desde Materiales, con los botones que ya existen ahí
                      (ver CentroPreservacionLista.jsx / ItemsGrid.jsx). El
                      backend ya soportaba este estado (así arranca cualquier
                      material antes de clasificarse); acá solo se hace
                      explícito en vez de ser un estado que solo la RPC conocía. */}
                  <button type="button" onClick={() => { updateLinea(idx, 'requierePreservacion', 'PENDIENTE'); updateLinea(idx, 'tipoResguardo', ''); updateLinea(idx, 'frecuencia', ''); }}
                    className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer min-h-[44px] ${
                      l.requierePreservacion === 'PENDIENTE' ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}>
                    <Clock size={16} /> Decidir después
                  </button>
                </div>
              </Field>

              {l.requierePreservacion === true && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fade-in">
                  <Field label="Tipo de resguardo" required error={errors[`tipoResguardo_${idx}`]} name={`tipoResguardo_${idx}`}>
                    <CreatableSelect value={l.tipoResguardo} onChange={(v) => updateLinea(idx, 'tipoResguardo', v)} options={catalogos.tiposResguardo} placeholder="Seleccionar…" error={errors[`tipoResguardo_${idx}`]} onAddOption={(v) => onAddCatalogo('tiposResguardo', v)} />
                  </Field>
                  <Field label="Frecuencia de checks" required error={errors[`frecuencia_${idx}`]} name={`frecuencia_${idx}`}>
                    <Select value={l.frecuencia} onChange={(e) => updateLinea(idx, 'frecuencia', e.target.value)} options={FRECUENCIAS.map((f) => f.nombre)} error={errors[`frecuencia_${idx}`]} />
                  </Field>
                </div>
              )}

              <Field label="Observaciones de la línea">
                <TextArea value={l.observaciones} onChange={(e) => updateLinea(idx, 'observaciones', e.target.value)} placeholder="Opcional" />
              </Field>

              <Field label="Evidencia fotográfica del material">
                <PhotoCapture photos={l.fotos} onChange={(fotos) => updateLinea(idx, 'fotos', fotos)} maxPhotos={15} />
              </Field>
            </Card>
          ))}

          <Button type="button" variant="secondary" size="md" icon={Plus} onClick={addLinea} className="w-full justify-center">
            Agregar material
          </Button>
        </div>

        <div className="flex justify-end gap-3 border-t-2 border-slate-200 dark:border-slate-800 pt-4 mt-6">
          <BackButton onBack={onClose} isDirty={isDirty} label="Atrás" />
          <Button type="submit" variant="confirm" icon={Save} loading={submitting} disabled={submitting}>
            {submitting ? 'Guardando…' : `Registrar recepción (${lineas.length} material${lineas.length > 1 ? 'es' : ''})`}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={!!confirmAction}
        tone="warning"
        title="Confirmar acción masiva"
        description={confirmAction ? `Esta acción va a ${confirmAction.label} y modificará datos escritos manualmente en algunas unidades.` : ''}
        confirmLabel="Aplicar"
        cancelLabel="Cancelar"
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction) applyUnitBulk(confirmAction.lineaIdx, confirmAction.field, confirmAction.value);
          setConfirmAction(null);
        }}
      />
    </Modal>
  );
}
