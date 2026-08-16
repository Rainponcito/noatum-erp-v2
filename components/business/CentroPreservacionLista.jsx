import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, MapPin, Truck, Tag, CheckCircle2, XCircle, PlayCircle, Eye, Info, Camera, CalendarClock, RotateCcw, FileText, Columns3, ArrowUpDown, MoreHorizontal, Layers, CalendarDays, ClipboardCheck, AlignLeft, AlignCenter, AlignRight, PanelTop, ArrowDownToLine, Upload, Printer } from 'lucide-react';
import { displayNoatumCode, formatDias, formatDisplay, fuzzyIncludes } from '@/lib/helpers';
import { CLASSIFICATION_ROLES, ROLES } from '@/lib/permissions';
import { PAINT_PALETTE } from '@/lib/constants';
import TextInput from '@/components/ui/TextInput';
import SearchInput from '@/components/ui/SearchInput';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import Modal from '@/components/ui/Modal';
import Field from '@/components/ui/Field';
import TextArea from '@/components/ui/TextArea';
import PaintBucketButton from '@/components/ui/PaintBucketButton';
import { parseMaterialesXlsx } from '@/lib/excel/materialesExcel';
import ItemsGrid from './ItemsGrid';

const PAINT_ROW_CLASS = Object.fromEntries(PAINT_PALETTE.map((c) => [c.key, c.rowClass]));

const EDITABLE_IMPORT_FIELDS = ['descripcion', 'proveedor', 'tag', 'itemCode', 'ubicacion', 'custodia', 'unidad'];

const PRESERVACION_EXPORT_COLUMNS = [
  { key: 'codigo', label: 'CODIGO NOATUM', width: 130 },
  { key: 'descripcion', label: 'DESCRIPCION', width: 340 },
  { key: 'proveedor', label: 'PROVEEDOR', width: 170 },
  { key: 'tag', label: 'TAG', width: 150 },
  { key: 'ubicacion', label: 'UBICACION', width: 140 },
  { key: 'stock', label: 'STOCK', width: 100 },
  { key: 'estadoStock', label: 'ESTADO STOCK', width: 130 },
  { key: 'preservacion', label: 'PRESERVACION', width: 140 },
  { key: 'proximoCheck', label: 'PROXIMO CHECK', width: 200 },
];

function escapeExcelHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const MODE_CONFIG = {
  materiales: {
    title: 'Todos los materiales',
    empty: 'No hay materiales disponibles para preservación.',
  },
  'pendientes-clasificacion': {
    title: 'Pendientes de clasificación',
    empty: 'No hay materiales pendientes de clasificar.',
  },
  'en-proceso': {
    title: 'En proceso',
    empty: 'No hay materiales en proceso de preservación.',
  },
  finalizados: {
    title: 'Finalizados hoy',
    empty: 'No se registraron chequeos finalizados hoy.',
  },
  vencidos: {
    title: 'Vencidos',
    empty: 'No hay materiales con preservación vencida.',
  },
};

const TABLE_COLUMNS = [
  { key: 'select', label: '', width: 46 },
  { key: 'codigo', label: 'CODIGO', width: 150 },
  { key: 'material', label: 'MATERIAL', width: 300 },
  { key: 'protocolo', label: 'PROTOCOLO', width: 180 },
  { key: 'ubicacion', label: 'UBICACION', width: 180 },
  { key: 'responsable', label: 'RESPONSABLE', width: 160 },
  { key: 'fechas', label: 'FECHAS', width: 210 },
  { key: 'estado', label: 'ESTADO', width: 130 },
  { key: 'evidencias', label: 'EVIDENCIAS', width: 110 },
  { key: 'acciones', label: 'ACCIONES', width: 132 },
];

const MATERIAL_COLUMNS = [
  { key: 'select', label: '', width: 46 },
  { key: 'codigo', label: 'CODIGO NOATUM', width: 132 },
  { key: 'descripcion', label: 'DESCRIPCION', width: 300, editable: 'descripcion' },
  { key: 'proveedor', label: 'PROVEEDOR', width: 150, editable: 'proveedor' },
  { key: 'tag', label: 'TAG', width: 150, editable: 'tag' },
  { key: 'itemCode', label: 'ITEM CODE', width: 145, editable: 'itemCode' },
  { key: 'ubicacion', label: 'UBICACION', width: 150, editable: 'ubicacion' },
  { key: 'custodia', label: 'CUSTODIA', width: 135, editable: 'custodia' },
  { key: 'unidad', label: 'UNIDAD', width: 78, editable: 'unidad' },
  { key: 'estado', label: 'ESTADO', width: 112 },
  { key: 'stock', label: 'STOCK', width: 82 },
  { key: 'estadoStock', label: 'ESTADO STOCK', width: 120 },
  { key: 'clasificacion', label: 'PRESERVACION', width: 150 },
  { key: 'acciones', label: 'ACCIONES', width: 132 },
];

const EXCEL_FONT_CLASSES = {
  sm: 'text-[10px]',
  md: 'text-[11px]',
  lg: 'text-xs',
};

const EXCEL_CELL_CLASSES = {
  compact: 'h-[38px]',
  normal: 'h-[46px]',
  large: 'h-[58px]',
};

const EXCEL_ALIGN_CLASSES = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

const EXCEL_JUSTIFY_CLASSES = {
  left: 'justify-start',
  center: 'justify-center',
  right: 'justify-end',
};

function compareRows(a, b, key) {
  const value = (row) => {
    if (key === 'codigo') return displayNoatumCode(row.item);
    if (key === 'material') return row.item?.descripcion || '';
    if (key === 'protocolo') return row.item?.tipoResguardo || '';
    if (key === 'ubicacion') return row.item?.ubicacion || '';
    if (key === 'responsable') return row.item?.responsable || '';
    if (key === 'fechas') return row.fechaProxima || '9999-99-99';
    if (key === 'estado') return row.estado || '';
    if (key === 'evidencias') return Number(row.fotoCount || 0);
    if (key === 'descripcion') return row.item?.descripcion || '';
    if (key === 'tag') return row.item?.tag || '';
    if (key === 'itemCode') return row.item?.itemCode || '';
    if (key === 'custodia') return row.item?.custodia || '';
    if (key === 'unidad') return row.item?.unidad || '';
    if (key === 'stock') return Number(row.stockInfo?.actual ?? 0);
    if (key === 'estadoStock') return row.estadoStock || '';
    if (key === 'clasificacion') return row.item?.clasificacionPreservacion || 'PENDIENTE';
    return '';
  };
  const va = value(a);
  const vb = value(b);
  if (typeof va === 'number' || typeof vb === 'number') return Number(va) - Number(vb);
  return String(va).localeCompare(String(vb), undefined, { numeric: true });
}

function clasificacionLabel(value) {
  if (value === 'REQUIERE') return 'Requiere preservación';
  if (value === 'NO_REQUIERE') return 'No requiere';
  if (value === 'CONTROL_INVENTARIO') return 'Control de inventario';
  return 'Pendiente';
}

function ClasificacionPill({ value }) {
  const tone = value === 'REQUIERE'
    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
    : value === 'NO_REQUIERE'
    ? 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
    : value === 'CONTROL_INVENTARIO'
    ? 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300'
    : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
  return <span className={`inline-flex max-w-full items-center justify-center truncate rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-wide ${tone}`}>{clasificacionLabel(value)}</span>;
}

function StockPill({ value }) {
  const n = Number(value || 0);
  const tone = n > 0
    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
    : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300';
  return <span className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-black ${tone}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{n}</span>;
}

function EstadoStockPill({ value }) {
  const disponible = String(value || '').toLowerCase().includes('disponible');
  return <span className={`inline-flex max-w-full items-center justify-center truncate rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-wide ${disponible ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300' : 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300'}`}>{value || 'Sin estado'}</span>;
}

function EditableMaterialCell({ row, field, children, onEditItem, excelAlign = 'center', excelFont = 'md' }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(row.item?.[field] || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(row.item?.[field] || '');
  }, [editing, field, row.item]);

  const commit = async () => {
    const next = String(draft || '').trim();
    const current = String(row.item?.[field] || '').trim();
    setEditing(false);
    if (next === current || !onEditItem) return;
    setSaving(true);
    try {
      await onEditItem(row.item.id, { ...row.item, [field]: next });
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') { setDraft(row.item?.[field] || ''); setEditing(false); }
        }}
        className={`h-8 w-full rounded-none border-2 border-blue-500 bg-white px-2 font-mono ${EXCEL_FONT_CLASSES[excelFont]} font-black uppercase tracking-wide text-slate-950 outline-none ring-2 ring-blue-500/15 dark:bg-slate-950 dark:text-white ${excelAlign === 'left' ? 'text-left' : excelAlign === 'right' ? 'text-right' : 'text-center'}`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => onEditItem && setEditing(true)}
      title={onEditItem ? 'Click para editar' : undefined}
      className={`group/cell flex min-h-8 w-full items-center rounded-none px-2 py-1 font-mono ${EXCEL_FONT_CLASSES[excelFont]} font-black uppercase tracking-wide text-slate-800 transition hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/20 dark:hover:text-blue-300 ${EXCEL_ALIGN_CLASSES[excelAlign]} ${EXCEL_JUSTIFY_CLASSES[excelAlign]} ${onEditItem ? 'cursor-text' : 'cursor-default'} ${saving ? 'opacity-60' : ''}`}
    >
      {children || <span className="text-slate-400">—</span>}
    </button>
  );
}

function ClasificarModal({ item, estadoObjetivo, esCorreccion, onClose, onConfirm }) {
  const [observacion, setObservacion] = useState('');
  const [saving, setSaving] = useState(false);

  const label = estadoObjetivo === 'REQUIERE'
    ? 'Sí requiere preservación'
    : estadoObjetivo === 'CONTROL_INVENTARIO'
    ? 'Control de inventario'
    : 'No requiere preservación';
  const motivoFaltante = esCorreccion && !observacion.trim();

  const handleConfirm = async () => {
    if (motivoFaltante) return;
    setSaving(true);
    try {
      await onConfirm(item.id, estadoObjetivo, observacion.trim() || undefined);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`${esCorreccion ? 'Corregir clasificación' : 'Clasificar'}: ${label}`} subtitle={`${displayNoatumCode(item)} — ${item.descripcion}`}>
      <div className="space-y-4 font-sans">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Esta decisión queda registrada con tu usuario, fecha y hora. {estadoObjetivo !== 'REQUIERE' && 'El material no se elimina ni desaparece del historial.'}
        </p>
        <Field label={esCorreccion ? 'Motivo de la corrección' : 'Observación (opcional)'} required={esCorreccion} error={motivoFaltante ? 'El motivo es obligatorio para corregir una clasificación' : undefined}>
          <TextArea value={observacion} onChange={(e) => setObservacion(e.target.value)} placeholder={esCorreccion ? 'Explicá por qué se corrige esta clasificación…' : 'Motivo, contexto o detalle de la decisión…'} />
        </Field>
        <div className="flex justify-end gap-3 border-t border-slate-150 dark:border-slate-800 pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="button" variant={estadoObjetivo === 'REQUIERE' ? 'confirm' : 'secondary'} onClick={handleConfirm} loading={saving} disabled={motivoFaltante}>
            Confirmar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// Lista reutilizable del Centro de Preservación: la misma tabla/tarjetas
// sirven para las pestañas Pendientes de clasificación, En proceso,
// Finalizados y Vencidos — solo cambia qué conjunto de materiales entra
// (decidido por el padre) y qué acción principal se ofrece por fila.
export default function CentroPreservacionLista({
  mode,
  rows = [],
  noRequiereRows = [],
  user,
  onEditItem,
  onPaintItems,
  onClasificar,
  onIniciarProtocolo,
  onVerHistorial,
  onVerFicha,
  showToast,
}) {
  const [searchDraft, setSearchDraft] = useState('');
  const [soloProximos, setSoloProximos] = useState(false);
  const [filterColor, setFilterColor] = useState('Todos');
  const [clasificando, setClasificando] = useState(null); // { item, estadoObjetivo }
  const [sort, setSort] = useState({ key: 'fechas', dir: 'asc' });
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState(['codigo', 'material', 'protocolo', 'ubicacion', 'responsable', 'fechas', 'estado', 'evidencias']);
  const [contextRowId, setContextRowId] = useState(null);
  const [selectedRowIds, setSelectedRowIds] = useState([]);
  const [excelAlign, setExcelAlign] = useState('center');
  const [headerAlign, setHeaderAlign] = useState('left');
  const importInputRef = useRef(null);
  const [importing, setImporting] = useState(false);
  const excelFont = 'md';
  const excelCell = 'normal';
  const [gridColumnWidths, setGridColumnWidths] = useState({});
  const activeColumns = mode === 'materiales' ? MATERIAL_COLUMNS : TABLE_COLUMNS;
  const showActionsColumn = mode !== 'pendientes-clasificacion';

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const storedAlign = localStorage.getItem('noatum_align_cp');
    if (storedAlign) setExcelAlign(storedAlign);
    const storedHeaderAlign = localStorage.getItem('noatum_header_align_cp');
    if (storedHeaderAlign) setHeaderAlign(storedHeaderAlign);
  }, []);
  useEffect(() => {
    if (mounted) localStorage.setItem('noatum_align_cp', excelAlign);
  }, [excelAlign, mounted]);
  useEffect(() => {
    if (mounted) localStorage.setItem('noatum_header_align_cp', headerAlign);
  }, [headerAlign, mounted]);

  useEffect(() => {
    setVisibleColumns(mode === 'materiales'
      ? MATERIAL_COLUMNS.map((col) => col.key)
      : ['select', 'codigo', 'material', 'protocolo', 'ubicacion', 'responsable', 'fechas', 'estado', 'evidencias', 'acciones']);
    setSelectedRowIds([]);
  }, [mode]);

  // Soporte tiene acceso absoluto a todo el sistema, sin excepción (ver
  // requireRole.js — el propio endpoint de clasificar ya lo deja pasar
  // sin mirar CLASSIFICATION_ROLES). Acá faltaba ese mismo criterio: sin
  // esto, Soporte veía "Ver ficha" en vez de los botones de clasificar,
  // aunque el servidor igual se lo permitía — mismo criterio que ya usa
  // hasAdminAccess() en el resto de la app.
  const canClassify = user?.role === ROLES.SOPORTE || CLASSIFICATION_ROLES.includes(user?.role);
  const useExcelGrid = true;
  const rowTone = mode === 'pendientes-clasificacion' ? 'pending' : mode === 'vencidos' ? 'danger' : mode === 'en-proceso' ? 'process' : undefined;
  const config = MODE_CONFIG[mode] || { title: '', empty: 'Sin resultados.' };
  // El filtro "Solo próximos a vencer" solo tiene sentido donde ya hay una
  // fecha próxima de preservación asignada (materiales en proceso).
  const showProximosToggle = mode === 'en-proceso';

  // Valor de celda por columna, usado tanto para el filtro nativo por
  // encabezado (grilla de "materiales") como para su checklist de valores
  // únicos — mismo criterio que compareRows, en formato texto.
  const cellValueFor = (row, key) => {
    if (key === 'codigo') return displayNoatumCode(row.item);
    if (key === 'material') return String(row.item?.descripcion || '');
    if (key === 'protocolo') return String(row.item?.tipoResguardo || 'Sin protocolo');
    if (key === 'ubicacion') return String(row.item?.ubicacion || '');
    if (key === 'responsable') return String(row.item?.responsable || 'Cola compartida');
    if (key === 'fechas') return row.fechaProxima ? `${formatDisplay(row.fechaProxima)} (${formatDias(row.dias)})` : '—';
    if (key === 'evidencias') return String(row.fotoCount || 0);
    if (key === 'stock') return String(row.stockInfo?.actual ?? 0);
    if (key === 'estadoStock') return String(row.estadoStock || '');
    if (key === 'estado') return String(row.estado || '');
    if (key === 'clasificacion') return clasificacionLabel(row.item.clasificacionPreservacion || 'PENDIENTE');
    return String(row.item?.[key] || '');
  };

  const [columnFilters, setColumnFilters] = useState({});

  const uniqueValuesForMateriales = useMemo(() => {
    const map = {};
    for (const col of activeColumns) {
      if (col.key === 'select' || col.key === 'acciones') continue;
      const set = new Set();
      for (const r of rows) set.add(cellValueFor(r, col.key));
      map[col.key] = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return map;
  }, [rows, activeColumns]);

  const filtered = useMemo(() => {
    const q = searchDraft.trim();
    let list = rows.filter((r) =>
      !q ||
      fuzzyIncludes(displayNoatumCode(r.item), q) ||
      fuzzyIncludes(r.item?.itemCode, q) ||
      fuzzyIncludes(r.item?.tag, q) ||
      fuzzyIncludes(r.item?.descripcion, q) ||
      fuzzyIncludes(r.item?.proveedor, q) ||
      fuzzyIncludes(r.item?.ubicacion, q) ||
      fuzzyIncludes(r.item?.guia, q) ||
      fuzzyIncludes(r.item?.recepcionCodigo, q)
    );
    if (showProximosToggle && soloProximos) {
      list = list.filter((r) => r.estado === 'Próximo');
    }
    if (filterColor !== 'Todos') {
      list = filterColor === 'Sin color'
        ? list.filter((r) => !r.item?.paintColor)
        : list.filter((r) => r.item?.paintColor === filterColor);
    }
    for (const [key, selectedList] of Object.entries(columnFilters)) {
      if (!selectedList || selectedList.length === 0) continue;
      list = list.filter((r) => selectedList.includes(cellValueFor(r, key)));
    }
    const sorted = [...list].sort((a, b) => compareRows(a, b, sort.key) * (sort.dir === 'asc' ? 1 : -1));
    return sorted;
  }, [rows, searchDraft, showProximosToggle, soloProximos, filterColor, sort, columnFilters, mode]);

  const toggleSort = (key) => {
    setSort((prev) => prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' });
  };

  const toggleColumn = (key) => {
    setVisibleColumns((prev) => prev.includes(key) ? prev.filter((col) => col !== key) : [...prev, key]);
  };

  const openClasificar = (item, estadoObjetivo) => {
    const actual = item.clasificacionPreservacion || 'PENDIENTE';
    setClasificando({ item, estadoObjetivo, esCorreccion: actual !== 'PENDIENTE' && actual !== estadoObjetivo });
  };

  const selectedAllVisible = filtered.length > 0 && filtered.every((r) => selectedRowIds.includes(r.item.id));
  const toggleSelectAllVisible = () => {
    setSelectedRowIds((prev) => selectedAllVisible
      ? prev.filter((id) => !filtered.some((r) => r.item.id === id))
      : Array.from(new Set([...prev, ...filtered.map((r) => r.item.id)])));
  };
  const toggleSelectedRow = (itemId) => setSelectedRowIds((prev) => prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]);
  // El bote de pintura antes era puramente local (useState, se perdía al
  // recargar y no lo veían otros dispositivos) — ahora el color vive en
  // items.paintColor (ver /api/items/paint) y llega sincronizado por el
  // mismo canal de Realtime que el resto del item.
  const paintedColors = useMemo(() => {
    const map = {};
    for (const r of rows) {
      if (r.item.paintColor) map[r.item.id] = r.item.paintColor;
    }
    return map;
  }, [rows]);
  const handlePaint = (colorKey) => {
    if (!selectedRowIds.length) return;
    onPaintItems?.(selectedRowIds, colorKey);
  };
  const clearPaint = () => {
    const paintedIds = Object.keys(paintedColors);
    if (!paintedIds.length) return;
    onPaintItems?.(paintedIds, null);
  };

  const handleAccionClasificacion = async (item, estado) => {
    if (!canClassify) return;
    await onClasificar?.(item.id, estado, 'Clasificación rápida desde grilla');
  };

  // Grilla tipo Excel para el modo "materiales" (ver ItemsGrid.jsx,
  // compartida con Materiales/Stock) — las demás pestañas (pendientes,
  // en proceso, finalizados, vencidos) siguen con la tabla de siempre
  // porque su columna de acciones son varios botones de flujo de trabajo
  // (clasificar, iniciar protocolo) que no encajan como celdas de grilla.
  const gridColumns = useMemo(() => activeColumns
    .filter((c) => c.key !== 'select' && visibleColumns.includes(c.key))
    .map((c) => ({ key: c.key, label: c.label, width: gridColumnWidths[c.key] || c.width })),
    [activeColumns, gridColumnWidths, visibleColumns]);

  const excelColumns = useMemo(() => MATERIAL_COLUMNS
    .filter((c) => c.key !== 'select')
    .map((c) => ({ key: c.key, label: c.label, width: gridColumnWidths[c.key] || c.width })),
    [gridColumnWidths]);

  const excelValueFor = (row, key) => {
    if (key === 'codigo') return displayNoatumCode(row.item);
    if (key === 'estado') return row.estado || '';
    if (key === 'stock') return row.stockInfo?.actual ?? 0;
    if (key === 'estadoStock') return row.estadoStock || '';
    if (key === 'clasificacion') return clasificacionLabel(row.item.clasificacionPreservacion || 'PENDIENTE');
    return row.item?.[key] || '';
  };

  const exportValueFor = (row, key) => {
    if (key === 'preservacion') return row.estado || '';
    if (key === 'proximoCheck') return row.fechaProxima ? `${formatDisplay(row.fechaProxima)} (${formatDias(row.dias)})` : '—';
    return excelValueFor(row, key);
  };

  const exportCellStyle = (row, key) => {
    const base = 'border:1px solid #d9e2ef;padding:8px 10px;text-align:center;font-size:11px;color:#020617;mso-number-format:"\\@";';
    if (key === 'codigo') return `${base}color:#2563eb;font-family:Consolas,monospace;`;
    if (key === 'descripcion') return `${base}font-weight:500;`;
    if (key === 'stock') {
      const stock = Number(row.stockInfo?.actual ?? 0);
      if (stock <= 0) return `${base}background:#fae1e7;color:#e11d48;font-weight:700;`;
      if (stock <= 5) return `${base}background:#fff2dc;color:#c2410c;font-weight:700;`;
      return `${base}background:#dcfce7;color:#047857;font-weight:700;`;
    }
    if (key === 'estadoStock') {
      if (row.estadoStock === 'Sin stock') return `${base}background:#fae1e7;color:#e11d48;font-weight:700;`;
      if (row.estadoStock === 'Crítico') return `${base}background:#fff2dc;color:#c2410c;font-weight:700;`;
      return `${base}background:#dff7ef;color:#059669;font-weight:700;`;
    }
    if (key === 'preservacion') {
      if (row.estado === 'Atrasado') return `${base}background:#fae1e7;color:#e11d48;font-weight:700;`;
      if (row.estado === 'Próximo') return `${base}background:#fff2dc;color:#ea580c;font-weight:700;`;
      if (row.estado === 'En Plazo') return `${base}background:#dff7ef;color:#059669;font-weight:700;`;
      if (row.estado === 'Sin registro') return `${base}background:#dff3ff;color:#0369a1;font-weight:700;`;
    }
    return base;
  };

  const exportPreservacionBonito = (baseRows) => {
    const dateStr = new Date().toLocaleDateString();
    const colgroup = ['40px', ...PRESERVACION_EXPORT_COLUMNS.map((col) => `${col.width}px`)];
    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Preservacion</x:Name><x:WorksheetOptions><x:FreezePanes/><x:FrozenNoSplit/><x:SplitHorizontal>1</x:SplitHorizontal><x:TopRowBottomPane>1</x:TopRowBottomPane><x:ActivePane>2</x:ActivePane><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
        <style>
          table { border-collapse: collapse; font-family: "Segoe UI", Arial, sans-serif; }
          th { background:#0f2147; color:#ffffff; border:1px solid #28466f; padding:12px 10px; font-size:11px; font-weight:700; text-align:center; }
          td { border:1px solid #d9e2ef; padding:8px 10px; font-size:11px; text-align:center; }
          .rownum { background:#fbfdff; color:#64748b; font-family:Consolas,monospace; }
        </style>
      </head>
      <body>
        <table>
          <colgroup>${colgroup.map((width) => `<col style="width:${width}" />`).join('')}</colgroup>
          <tr>
            <th style="background-color:#0b1733;color:#ffffff;border:1px solid #28466f;padding:12px 10px;text-align:center;font-size:11px;font-weight:700;"> </th>
            ${PRESERVACION_EXPORT_COLUMNS.map((col) => `<th style="background-color:#0f2147;color:#ffffff;border:1px solid #28466f;padding:12px 10px;text-align:center;font-size:11px;font-weight:700;">${escapeExcelHtml(col.label)}</th>`).join('')}
          </tr>
          ${baseRows.map((row, idx) => `
            <tr>
              <td class="rownum">${idx + 1}</td>
              ${PRESERVACION_EXPORT_COLUMNS.map((col) => `<td style="${exportCellStyle(row, col.key)}">${escapeExcelHtml(exportValueFor(row, col.key))}</td>`).join('')}
            </tr>
          `).join('')}
        </table>
        <div style="font-family:Segoe UI,Arial,sans-serif;font-size:10px;color:#64748b;margin-top:8px;">NOATUM LOGISTICS - ERP PORTAL · Reporte generado el ${escapeExcelHtml(dateStr)}</div>
      </body>
      </html>
    `;

    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'noatum_preservacion_materiales.xls';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportXlsx = () => {
    const base = selectedRowIds.length ? filtered.filter((row) => selectedRowIds.includes(row.item.id)) : filtered;
    exportPreservacionBonito(base);
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    try {
      const parsedRows = await parseMaterialesXlsx(file, excelColumns);
      let updated = 0;
      let unchanged = 0;
      let notFound = 0;
      let failed = 0;

      for (const row of parsedRows) {
        const found = rows.find((r) => r.item.id === row.id);
        if (!found) { notFound++; continue; }

        const changes = {};
        for (const field of EDITABLE_IMPORT_FIELDS) {
          if (!(field in row.values)) continue;
          const nextVal = row.values[field];
          if ((found.item[field] || '') !== nextVal) changes[field] = nextVal;
        }
        if (!Object.keys(changes).length) { unchanged++; continue; }

        const ok = await onEditItem?.(found.item.id, { ...found.item, ...changes }, { silent: true });
        if (ok) updated++; else failed++;
      }

      showToast?.(
        `Importación completa: ${updated} actualizado(s), ${unchanged} sin cambios, ${notFound} no encontrado(s)${failed ? `, ${failed} con error` : ''}.`,
        failed ? 'warning' : 'success'
      );
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handlePrintSelectedPdf = () => {
    const base = selectedRowIds.length ? filtered.filter((row) => selectedRowIds.includes(row.item.id)) : filtered;
    if (!base.length) return;
    const title = selectedRowIds.length ? 'Materiales seleccionados' : 'Materiales filtrados';
    const rowsHtml = base.map((row, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(displayNoatumCode(row.item))}</td>
        <td>${escapeHtml(row.item.descripcion || '')}</td>
        <td>${escapeHtml(row.item.proveedor || '')}</td>
        <td>${escapeHtml(row.item.tag || '')}</td>
        <td>${escapeHtml(row.item.ubicacion || '')}</td>
        <td>${escapeHtml(row.stockInfo?.actual ?? 0)}</td>
        <td>${escapeHtml(row.estadoStock || '')}</td>
        <td>${escapeHtml(row.estado || '')}</td>
        <td>${escapeHtml(row.fechaProxima ? `${formatDisplay(row.fechaProxima)} (${formatDias(row.dias)})` : '—')}</td>
      </tr>
    `).join('');
    const html = `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${escapeHtml(title)}</title>
          <style>
            @page { size: A4 landscape; margin: 12mm; }
            * { box-sizing: border-box; }
            body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; }
            header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0f2147; padding-bottom: 10px; margin-bottom: 14px; }
            h1 { margin: 0; font-size: 18px; text-transform: uppercase; letter-spacing: .04em; }
            .meta { text-align: right; font-size: 11px; color: #475569; font-weight: 700; }
            table { width: 100%; border-collapse: collapse; font-size: 10px; }
            th { background: #0f2147; color: white; border: 1px solid #28466f; padding: 7px 6px; text-align: center; }
            td { border: 1px solid #cbd5e1; padding: 6px; text-align: center; }
            td:nth-child(3) { text-align: left; font-weight: 700; }
            tbody tr:nth-child(even) { background: #f1f5f9; }
            .footer { margin-top: 10px; font-size: 10px; color: #64748b; }
          </style>
        </head>
        <body>
          <header>
            <div>
              <h1>NOATUM LOGISTICS - ${escapeHtml(title)}</h1>
              <div class="footer">Centro de Preservación · ${escapeHtml(mode.replaceAll('-', ' ').toUpperCase())}</div>
            </div>
            <div class="meta">
              <div>Registros: ${base.length}</div>
              <div>Generado: ${new Date().toLocaleString('es-CL')}</div>
            </div>
          </header>
          <table>
            <thead>
              <tr>
                <th>#</th><th>CODIGO NOATUM</th><th>DESCRIPCION</th><th>PROVEEDOR</th><th>TAG</th><th>UBICACION</th><th>STOCK</th><th>ESTADO STOCK</th><th>PRESERVACION</th><th>PROXIMO CHECK</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <script>window.onload = () => { window.focus(); window.print(); };</script>
        </body>
      </html>
    `;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast?.('El navegador bloqueó la ventana de impresión.', 'error');
      return;
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  };

  const handleGridColumnResize = (key, newWidth) => {
    setGridColumnWidths((prev) => ({ ...prev, [key]: Math.round(newWidth) }));
  };

  const rowActionsForMateriales = (itemId, closeMenu) => {
    const row = filtered.find((r) => r.item.id === itemId);
    if (!row) return null;
    const clasif = row.item.clasificacionPreservacion || 'PENDIENTE';
    return (
      <>
        <button type="button" className="w-full text-left px-3 py-2 font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80" onClick={() => { onVerFicha(itemId); closeMenu(); }}>
          Ver ficha
        </button>
        <button type="button" className="w-full text-left px-3 py-2 font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80" onClick={() => { onVerHistorial(itemId); closeMenu(); }}>
          Historial y evidencias
        </button>
        {canClassify && (
          <>
            <div className="my-1 border-t border-slate-150 dark:border-slate-800" />
            <button type="button" className="w-full text-left px-3 py-2 font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10" onClick={() => { openClasificar(row.item, 'REQUIERE'); closeMenu(); }}>
              Requiere preservación
            </button>
            <button type="button" className="w-full text-left px-3 py-2 font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80" onClick={() => { openClasificar(row.item, 'NO_REQUIERE'); closeMenu(); }}>
              No requiere
            </button>
            <button type="button" className="w-full text-left px-3 py-2 font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10" onClick={() => { openClasificar(row.item, 'CONTROL_INVENTARIO'); closeMenu(); }}>
              Control de inventario
            </button>
          </>
        )}
        {clasif === 'REQUIERE' && (
          <>
            <div className="my-1 border-t border-slate-150 dark:border-slate-800" />
            <button type="button" className="w-full text-left px-3 py-2 font-semibold text-violet-600 dark:text-violet-400 hover:bg-violet-500/10" onClick={() => { onIniciarProtocolo(itemId); closeMenu(); }}>
              Abrir protocolo
            </button>
          </>
        )}
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div data-tour="preservacion-header" className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-4 shadow-none">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-450 dark:text-slate-500">Vista operacional</p>
            <h2 className="mt-1 text-lg font-black text-slate-950 dark:text-white">{config.title}</h2>
            <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{filtered.length} registros filtrados. Click en columnas para ordenar.</p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onClear={() => setSearchDraft('')}
              placeholder="Buscar en esta vista..."
              className="w-full sm:w-[24rem]"
              inputClassName="normal-case rounded-lg border-slate-250 bg-white text-xs font-bold dark:border-slate-800 dark:bg-slate-950"
            />
            <div className="relative">
              <Button type="button" variant="secondary" size="sm" icon={Columns3} onClick={() => setColumnsOpen((v) => !v)}>
                Columnas
              </Button>
              {columnsOpen && (
                <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-950">
                   {activeColumns.map((col) => (
                    <label key={col.key} className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900">
                      <input type="checkbox" checked={visibleColumns.includes(col.key)} onChange={() => toggleColumn(col.key)} className="h-4 w-4 rounded border-slate-300" />
                      {col.label || 'Seleccionar'}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 dark:border-slate-900">
          <span className="rounded-full bg-blue-100 px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-blue-700 dark:bg-blue-500/10 dark:text-blue-400">{mode.replaceAll('-', ' ')}</span>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Orden: {activeColumns.find((c) => c.key === sort.key)?.label || sort.key} {sort.dir === 'asc' ? 'ascendente' : 'descendente'}</span>
          {/* Filtrar por color del bote de pintura, mismo criterio que en
              Materiales/Stock (ItemsView.jsx). */}
          <div className="relative shrink-0">
            <span
              className="absolute left-3 top-1/2 h-3 w-3 -translate-y-1/2 shrink-0 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/10"
              style={{ backgroundColor: PAINT_PALETTE.find((c) => c.key === filterColor)?.swatch || '#cbd5e1' }}
            />
            <select
              value={filterColor}
              onChange={(e) => setFilterColor(e.target.value)}
              className="pl-9 pr-8 min-h-[34px] rounded-lg border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-705 dark:text-slate-200 outline-none cursor-pointer focus:ring-1 focus:ring-blue-500/50 appearance-none"
            >
              <option value="Todos">Todos los colores</option>
              <option value="Sin color">Sin color</option>
              {PAINT_PALETTE.map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
              <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
            </div>
          </div>
          {showProximosToggle && (
            <label className="ml-auto flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400 select-none cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={soloProximos}
                onChange={(e) => setSoloProximos(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
              />
              <CalendarClock size={14} className="text-amber-500" />
              Solo proximos a vencer
            </label>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex flex-wrap items-center gap-2 p-2">
          <button type="button" onClick={toggleSelectAllVisible} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900">
            {selectedAllVisible ? 'Quitar selección' : 'Seleccionar visibles'}
          </button>
          <div className="h-7 border-l border-slate-200 dark:border-slate-800" />
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden shrink-0">
            {[
              { key: 'left', icon: AlignLeft, label: 'Alinear a la izquierda' },
              { key: 'center', icon: AlignCenter, label: 'Centrar' },
              { key: 'right', icon: AlignRight, label: 'Alinear a la derecha' },
            ].map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                type="button"
                title={label}
                onClick={() => setExcelAlign(key)}
                className={`p-2 transition-colors ${excelAlign === key ? 'bg-primary-500/10 text-primary-500' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
          <button
            type="button"
            title="Centrar encabezados"
            onClick={() => setHeaderAlign((v) => (v === 'center' ? 'left' : 'center'))}
            className={`p-2 rounded-lg border transition-colors ${headerAlign === 'center' ? 'border-primary-500 bg-primary-500/10 text-primary-500' : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
          >
            <PanelTop size={14} />
          </button>
          <div className="h-7 border-l border-slate-200 dark:border-slate-800" />
          <PaintBucketButton
            disabled={!selectedRowIds.length}
            disabledClear={!Object.keys(paintedColors).length}
            onPaint={handlePaint}
            onClear={clearPaint}
          />
          {mode === 'materiales' && (
            <>
              <div className="h-7 border-l border-slate-200 dark:border-slate-800" />
              <input ref={importInputRef} type="file" accept=".xlsx" className="hidden" onChange={handleImportFile} />
              <button
                type="button"
                onClick={handleExportXlsx}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900"
              >
                <ArrowDownToLine size={14} />
                Exportar Excel
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                disabled={importing || !onEditItem}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900"
              >
                <Upload size={14} />
                {importing ? 'Importando...' : 'Importar Excel'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handlePrintSelectedPdf}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900"
            title={selectedRowIds.length ? 'Imprimir seleccionados como PDF' : 'Imprimir filtrados como PDF'}
          >
            <Printer size={14} />
            PDF
          </button>
          <span className="ml-auto rounded-full bg-slate-100 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">{selectedRowIds.length} seleccionada(s)</span>
        </div>
      </div>

      {/* Buscador legacy sustituido por toolbar Enterprise. */}
      <div className="hidden">
        <div className="relative w-full max-w-lg">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <TextInput
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Buscar por Código Noatum, Item Code, TAG, descripción, proveedor o ubicación…"
            className="pl-9"
          />
        </div>
        {showProximosToggle && (
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400 select-none cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={soloProximos}
              onChange={(e) => setSoloProximos(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
            />
            <CalendarClock size={14} className="text-amber-500" />
            Solo próximos a vencer
          </label>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Search} title={config.title} subtitle={config.empty} />
      ) : (
        <>
        {useExcelGrid ? (
          <div className="hidden lg:block">
            <ItemsGrid
              rows={filtered}
              columns={gridColumns}
              isAdmin={canClassify}
              threshold={5}
              selectedIds={selectedRowIds}
              onSelectionChange={setSelectedRowIds}
              onEditField={(item, field, value) => onEditItem(item.id, { ...item, [field]: value })}
              onOpenDetail={onVerFicha}
              onDeleteRequest={() => {}}
              onColumnResize={handleGridColumnResize}
              rowHeight={excelCell === 'compact' ? 28 : excelCell === 'large' ? 44 : 34}
              align={excelAlign}
              fontSize={excelFont}
              headerAlign={headerAlign}
              paintedColors={paintedColors}
              uniqueValuesForCol={uniqueValuesForMateriales}
              columnFilters={columnFilters}
              onColumnFiltersChange={(key, selected) => setColumnFilters((prev) => ({ ...prev, [key]: selected }))}
              sortKey={sort.key}
              sortDir={sort.dir}
              onSortChange={(key, dir) => setSort({ key, dir })}
              renderRowActions={rowActionsForMateriales}
              onActionClick={handleAccionClasificacion}
              rowTone={rowTone}
            />
          </div>
        ) : (
        <div className="hidden overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm dark:border-slate-800/80 dark:bg-slate-900/40 lg:block">
          <div className="max-h-[66vh] overflow-auto pb-3 pr-4 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable_both-edges]">
            <table className="min-w-[1320px] w-full border-separate border-spacing-0 table-fixed text-left">
              <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur dark:bg-[#131b35]/95">
                <tr>
                  {activeColumns.filter((col) => visibleColumns.includes(col.key)).map((col) => (
                    <th key={col.key} style={{ width: col.width }} className="border-b border-slate-200 px-4 py-3 dark:border-slate-800 text-center font-black uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                      {col.key === 'select' ? (
                        <input type="checkbox" checked={selectedAllVisible} onChange={toggleSelectAllVisible} className="h-4 w-4 rounded border-slate-300" aria-label="Seleccionar filas visibles" />
                      ) : (
                        <button type="button" onClick={() => toggleSort(col.key)} className="inline-flex items-center justify-center gap-1.5 rounded-md transition-colors hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:hover:text-blue-300">
                          {col.label.toUpperCase()}
                          <ArrowUpDown size={12} />
                        </button>
                      )}
                    </th>
                  ))}
                  {showActionsColumn && <th className="sticky right-0 w-[210px] border-b border-slate-200 px-4 py-3 dark:border-slate-800 bg-slate-100/95 text-center font-mono text-[10px] font-black uppercase tracking-[0.12em] text-slate-600 dark:bg-[#131b35]/95 dark:text-slate-300">ACCIONES</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, idx) => (
                  <MaterialTableRow
                    key={r.item.id}
                    row={r}
                    mode={mode}
                    idx={idx}
                    visibleColumns={visibleColumns}
                    canClassify={canClassify}
                    contextOpen={contextRowId === r.item.id}
                    onToggleContext={() => setContextRowId((id) => id === r.item.id ? null : r.item.id)}
                    onClasificar={(estadoObjetivo) => openClasificar(r.item, estadoObjetivo)}
                    onEditItem={onEditItem}
                    showActionsColumn={showActionsColumn}
                    selected={selectedRowIds.includes(r.item.id)}
                    paintColor={paintedColors[r.item.id]}
                    onToggleSelected={() => toggleSelectedRow(r.item.id)}
                    excelAlign={excelAlign}
                    excelFont={excelFont}
                    excelCell={excelCell}
                    onIniciarProtocolo={onIniciarProtocolo}
                    onVerHistorial={onVerHistorial}
                    onVerFicha={onVerFicha}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:hidden">
          {filtered.map((r) => (
            <MaterialCard
              key={r.item.id}
              row={r}
              mode={mode}
              canClassify={canClassify}
              onClasificar={(estadoObjetivo) => openClasificar(r.item, estadoObjetivo)}
              onEditItem={onEditItem}
              onIniciarProtocolo={onIniciarProtocolo}
              onVerHistorial={onVerHistorial}
              onVerFicha={onVerFicha}
            />
          ))}
        </div>
        </>
      )}

      {mode === 'pendientes-clasificacion' && noRequiereRows.length > 0 && (
        <div className="pt-2">
          <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <RotateCcw size={13} /> Corregir clasificación — marcados "No requiere"
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {noRequiereRows.map((r) => (
              <MaterialCard
                key={r.item.id}
                row={r}
                mode="correccion"
                canClassify={canClassify}
                onClasificar={() => setClasificando({ item: r.item, estadoObjetivo: 'REQUIERE', esCorreccion: true })}
                onIniciarProtocolo={onIniciarProtocolo}
                onVerHistorial={onVerHistorial}
                onVerFicha={onVerFicha}
              />
            ))}
          </div>
        </div>
      )}

      {clasificando && (
        <ClasificarModal
          item={clasificando.item}
          estadoObjetivo={clasificando.estadoObjetivo}
          esCorreccion={clasificando.esCorreccion}
          onClose={() => setClasificando(null)}
          onConfirm={onClasificar}
        />
      )}
    </div>
  );
}

function MaterialCard({ row, mode, canClassify, onClasificar, onIniciarProtocolo, onVerHistorial, onVerFicha }) {
  return (
    <Card hoverable padding="p-4.5" className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">{displayNoatumCode(row.item)}</span>
          <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">{row.item.descripcion}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <Badge status={row.estado} />
          <ClasificacionPill value={row.item.clasificacionPreservacion} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs border-t border-slate-150 dark:border-slate-850 pt-3">
        <div className="flex items-center gap-1.5 min-w-0 text-slate-600 dark:text-slate-400">
          <Truck size={13} className="shrink-0 text-slate-400" />
          <span className="truncate">{row.item.proveedor || '—'}</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0 text-slate-600 dark:text-slate-400">
          <Tag size={13} className="shrink-0 text-slate-400" />
          <span className="truncate font-mono">{row.item.tag || row.item.itemCode || '—'}</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0 text-slate-600 dark:text-slate-400 col-span-2">
          <MapPin size={13} className="shrink-0 text-slate-400" />
          <span className="truncate">{row.item.ubicacion || '—'}</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/50 p-2.5 text-center">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-450">Última</p>
          <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">{formatDisplay(row.fechaUltimo) || '—'}</p>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-450">Próxima</p>
          <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">{formatDisplay(row.fechaProxima) || '—'}</p>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-450 flex items-center justify-center gap-0.5"><Camera size={10} /> Evid.</p>
          <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">{row.fotoCount || 0}</p>
        </div>
      </div>

      <div className="mt-auto pt-1">
        <RowActions
          mode={mode}
          row={row}
          canClassify={canClassify}
          onClasificar={onClasificar}
          onIniciarProtocolo={onIniciarProtocolo}
          onVerHistorial={onVerHistorial}
          onVerFicha={onVerFicha}
          stacked
        />
      </div>
    </Card>
  );
}

function MaterialTableRow({ row, mode, idx, visibleColumns, canClassify, contextOpen, onToggleContext, onClasificar, onIniciarProtocolo, onVerHistorial, onVerFicha, onEditItem, showActionsColumn = true, selected = false, paintColor, onToggleSelected, excelAlign = 'center', excelFont = 'md', excelCell = 'normal' }) {
  const isMateriales = mode === 'materiales';
  const alignClass = EXCEL_ALIGN_CLASSES[excelAlign] || EXCEL_ALIGN_CLASSES.center;
  const cellBase = isMateriales
    ? `${EXCEL_CELL_CLASSES[excelCell]} border-b border-r border-slate-300 px-1.5 py-1 align-middle font-mono ${EXCEL_FONT_CLASSES[excelFont]} ${alignClass} dark:border-slate-800`
    : `${excelCell === 'compact' ? 'h-[72px]' : excelCell === 'large' ? 'h-[112px]' : 'h-[92px]'} border-b border-r border-slate-200 px-4 py-3 align-middle ${EXCEL_FONT_CLASSES[excelFont]} ${alignClass} dark:border-slate-900`;
  const rowTone = paintColor ? PAINT_ROW_CLASS[paintColor] : selected ? 'bg-blue-50 dark:bg-blue-950/20' : idx % 2 ? 'bg-slate-50/50 dark:bg-slate-900/30' : 'bg-white dark:bg-slate-950';
  return (
    <tr className={`${rowTone} group transition-colors hover:bg-blue-50/60 dark:hover:bg-[#101b36]`}>
      {visibleColumns.includes('select') && (
        <td className={`${cellBase} text-center`}>
          <input type="checkbox" checked={selected} onChange={onToggleSelected} className="h-4 w-4 rounded border-slate-300" aria-label={`Seleccionar ${displayNoatumCode(row.item)}`} />
        </td>
      )}
      {visibleColumns.includes('codigo') && (
        <td className={`${cellBase} text-center`}>
          <div className="font-mono text-[11px] font-black text-slate-950 dark:text-white">{displayNoatumCode(row.item)}</div>
          {!isMateriales && <div className="mt-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">{row.item.itemCode || 'Sin Item Code'}</div>}
        </td>
      )}
      {visibleColumns.includes('descripcion') && (
        <td className={`${cellBase} text-center`}>
          <EditableMaterialCell row={row} field="descripcion" onEditItem={onEditItem} excelAlign={excelAlign} excelFont={excelFont}>{row.item.descripcion}</EditableMaterialCell>
        </td>
      )}
      {visibleColumns.includes('proveedor') && (
        <td className={`${cellBase} text-center`}>
          <EditableMaterialCell row={row} field="proveedor" onEditItem={onEditItem} excelAlign={excelAlign} excelFont={excelFont}>{row.item.proveedor}</EditableMaterialCell>
        </td>
      )}
      {visibleColumns.includes('tag') && (
        <td className={`${cellBase} text-center`}>
          <EditableMaterialCell row={row} field="tag" onEditItem={onEditItem} excelAlign={excelAlign} excelFont={excelFont}>{row.item.tag}</EditableMaterialCell>
        </td>
      )}
      {visibleColumns.includes('itemCode') && (
        <td className={`${cellBase} text-center`}>
          <EditableMaterialCell row={row} field="itemCode" onEditItem={onEditItem} excelAlign={excelAlign} excelFont={excelFont}>{row.item.itemCode}</EditableMaterialCell>
        </td>
      )}
      {visibleColumns.includes('material') && (
        <td className={cellBase}>
          <div className="max-w-[300px] font-black leading-snug text-slate-900 dark:text-slate-100">{row.item.descripcion}</div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 dark:bg-slate-900"><Tag size={11} />{row.item.tag || 'Sin TAG'}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 dark:bg-slate-900"><Truck size={11} />{row.item.proveedor || 'Sin proveedor'}</span>
            <ClasificacionPill value={row.item.clasificacionPreservacion} />
          </div>
        </td>
      )}
      {visibleColumns.includes('protocolo') && (
        <td className={`${cellBase} text-center`}>
          <ProtocolPills value={row.item.tipoResguardo} />
        </td>
      )}
      {visibleColumns.includes('ubicacion') && (
        <td className={`${cellBase} text-center`}>
          {isMateriales ? (
            <EditableMaterialCell row={row} field="ubicacion" onEditItem={onEditItem} excelAlign={excelAlign} excelFont={excelFont}>{row.item.ubicacion}</EditableMaterialCell>
          ) : (
            <span className="inline-flex max-w-[180px] items-center justify-center gap-1.5 truncate rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              <MapPin size={12} /> {row.item.ubicacion || 'Sin ubicacion'}
            </span>
          )}
        </td>
      )}
      {visibleColumns.includes('custodia') && (
        <td className={`${cellBase} text-center`}>
          <EditableMaterialCell row={row} field="custodia" onEditItem={onEditItem} excelAlign={excelAlign} excelFont={excelFont}>{row.item.custodia}</EditableMaterialCell>
        </td>
      )}
      {visibleColumns.includes('unidad') && (
        <td className={`${cellBase} text-center`}>
          <EditableMaterialCell row={row} field="unidad" onEditItem={onEditItem} excelAlign={excelAlign} excelFont={excelFont}>{row.item.unidad}</EditableMaterialCell>
        </td>
      )}
      {visibleColumns.includes('responsable') && (
        <td className={`${cellBase} text-center`}>
          <span className="text-xs font-bold text-slate-600 dark:text-slate-400">{row.item.responsable || 'Cola compartida'}</span>
        </td>
      )}
      {visibleColumns.includes('fechas') && (
        <td className={`${cellBase} text-center`}>
          <div className="mx-auto flex min-w-[150px] flex-col gap-2 text-left text-xs font-semibold text-slate-600 dark:text-slate-400">
            <div className="grid grid-cols-[16px_1fr] items-center gap-x-2 gap-y-0.5 rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-900/70">
              <CalendarDays size={13} className="row-span-2 text-slate-400" />
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">Ultima</span>
              <span className="font-mono text-[11px] font-black leading-none text-slate-900 dark:text-slate-200">{formatDisplay(row.fechaUltimo)}</span>
            </div>
            <div className="grid grid-cols-[16px_1fr] items-center gap-x-2 gap-y-0.5 rounded-lg bg-blue-50/70 px-2 py-1.5 dark:bg-blue-950/20">
              <CalendarClock size={13} className="row-span-2 text-blue-500" />
              <span className="text-[9px] font-black uppercase tracking-wider text-blue-500/80">Proxima</span>
              <span className="font-mono text-[11px] font-black leading-none text-slate-900 dark:text-slate-200">{formatDisplay(row.fechaProxima)}</span>
            </div>
          </div>
        </td>
      )}
      {visibleColumns.includes('estado') && (
        <td className={`${cellBase} text-center`}><Badge status={row.estado} /></td>
      )}
      {visibleColumns.includes('stock') && (
        <td className={`${cellBase} text-center`}><StockPill value={row.stockInfo?.actual} /></td>
      )}
      {visibleColumns.includes('estadoStock') && (
        <td className={`${cellBase} text-center`}><EstadoStockPill value={row.estadoStock} /></td>
      )}
      {visibleColumns.includes('clasificacion') && (
        <td className={`${cellBase} text-center`}><ClasificacionPill value={row.item.clasificacionPreservacion} /></td>
      )}
      {visibleColumns.includes('evidencias') && (
        <td className={`${cellBase} text-center`}>
          <span className="inline-flex items-center justify-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 dark:bg-slate-900 dark:text-slate-300"><Camera size={13} />{row.fotoCount || 0}</span>
        </td>
      )}
      {showActionsColumn && <td className={`${isMateriales ? `${EXCEL_CELL_CLASSES[excelCell]} border-b border-l border-slate-300 bg-white px-1 py-1 dark:border-slate-800 dark:bg-slate-950` : 'sticky right-0 h-[92px] border-b border-slate-100 bg-inherit px-4 py-3 dark:border-slate-900'} text-center align-middle`}>
        <div className="relative inline-flex items-center justify-center">
          {isMateriales ? (
            <div className="flex min-w-[232px] items-center justify-center gap-1.5">
              {canClassify && (
                <>
                  <button type="button" title="Requiere preservación" onClick={() => onClasificar('REQUIERE')} className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-500 bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700 cursor-pointer">
                    <CheckCircle2 size={15} />
                  </button>
                  <button type="button" title="No requiere" onClick={() => onClasificar('NO_REQUIERE')} className="grid h-8 w-8 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900 cursor-pointer">
                    <XCircle size={15} />
                  </button>
                  <button type="button" title="Control de inventario" onClick={() => onClasificar('CONTROL_INVENTARIO')} className="grid h-8 w-8 place-items-center rounded-lg border border-blue-300 bg-blue-50 text-blue-700 shadow-sm transition hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-300 cursor-pointer">
                    <ClipboardCheck size={15} />
                  </button>
                </>
              )}
              <button type="button" title="Ver ficha" onClick={() => onVerFicha(row.item.id)} className="grid h-8 w-8 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900 cursor-pointer">
                <Info size={15} />
              </button>
              <button type="button" title="Historial y evidencias" onClick={() => onVerHistorial(row.item.id)} className="grid h-8 w-8 place-items-center rounded-lg border border-sky-300 bg-sky-50 text-sky-700 shadow-sm transition hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-300 cursor-pointer">
                <Eye size={15} />
              </button>
              <button type="button" title="Abrir protocolo" onClick={() => onIniciarProtocolo(row.item.id)} className="grid h-8 w-8 place-items-center rounded-lg border border-violet-300 bg-violet-50 text-violet-700 shadow-sm transition hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/30 dark:text-violet-300 cursor-pointer">
                <Layers size={15} />
              </button>
            </div>
          ) : (
            <>
              <RowActions
                mode={mode}
                row={row}
                canClassify={canClassify}
                onClasificar={onClasificar}
                onIniciarProtocolo={onIniciarProtocolo}
                onVerHistorial={onVerHistorial}
                onVerFicha={onVerFicha}
                tableCompact
              />
              <Button type="button" size="icon" variant="ghost" icon={MoreHorizontal} onClick={onToggleContext} aria-label="Abrir menu contextual" />
              {contextOpen && (
                <div className="absolute right-0 top-full z-20 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 text-left shadow-xl dark:border-slate-800 dark:bg-slate-950">
                  <button type="button" onClick={() => onVerFicha(row.item.id)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"><Info size={14} /> Ver ficha del material</button>
                  <button type="button" onClick={() => onVerHistorial(row.item.id)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"><Eye size={14} /> Historial y evidencias</button>
                  <button type="button" onClick={() => onIniciarProtocolo(row.item.id)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"><Layers size={14} /> Abrir protocolo</button>
                </div>
              )}
            </>
          )}
        </div>
      </td>}
    </tr>
  );
}

function ProtocolPills({ value }) {
  const parts = String(value || '').split(',').map((v) => v.trim()).filter(Boolean);
  if (!parts.length) return <span className="text-xs font-bold text-slate-400">Sin protocolo</span>;
  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      {parts.map((part) => (
        <span key={part} className="inline-flex max-w-[170px] items-center justify-center gap-1 rounded-2xl border border-blue-300/60 bg-blue-50 px-3 py-2 text-center text-[10px] font-black uppercase leading-tight tracking-wide text-blue-700 shadow-sm dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">
          <FileText size={11} /> {part}
        </span>
      ))}
    </div>
  );
}

function RowActions({ mode, row, canClassify, onClasificar, onIniciarProtocolo, onVerHistorial, onVerFicha, stacked, tableCompact }) {
  const wrapClass = stacked ? 'flex flex-col gap-1.5' : 'flex items-center justify-center gap-1.5 flex-wrap';

  if (mode === 'correccion') {
    if (!canClassify) return <Button size="sm" variant="secondary" icon={Info} onClick={() => onVerFicha(row.item.id)}>Ver ficha</Button>;
    return <Button size="sm" variant="secondary" icon={RotateCcw} onClick={onClasificar}>Corregir a "Sí requiere"</Button>;
  }

  if (mode === 'materiales' || mode === 'pendientes-clasificacion') {
    if (!canClassify) {
      return (
        <Button size="sm" variant="secondary" icon={Info} onClick={() => onVerFicha(row.item.id)}>Ver ficha</Button>
      );
    }
    if (mode === 'pendientes-clasificacion' && tableCompact) {
      return (
        <div className="flex min-w-[118px] items-center justify-center gap-1.5">
          <button type="button" title="Requiere preservación" onClick={() => onClasificar('REQUIERE')} className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-500 bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700 cursor-pointer">
            <CheckCircle2 size={15} />
          </button>
          <button type="button" title="No requiere" onClick={() => onClasificar('NO_REQUIERE')} className="grid h-8 w-8 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900 cursor-pointer">
            <XCircle size={15} />
          </button>
          <button type="button" title="Control de inventario" onClick={() => onClasificar('CONTROL_INVENTARIO')} className="grid h-8 w-8 place-items-center rounded-lg border border-blue-300 bg-blue-50 text-blue-700 shadow-sm transition hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-300 cursor-pointer">
            <ClipboardCheck size={15} />
          </button>
        </div>
      );
    }
    if (mode === 'materiales' && tableCompact) {
      return (
        <div className="flex min-w-[108px] items-center justify-center gap-1">
          <button type="button" title="Requiere preservación" onClick={() => onClasificar('REQUIERE')} className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-500 bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700 cursor-pointer">
            <CheckCircle2 size={15} />
          </button>
          <button type="button" title="No requiere" onClick={() => onClasificar('NO_REQUIERE')} className="grid h-8 w-8 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900 cursor-pointer">
            <XCircle size={15} />
          </button>
          <button type="button" title="Control de inventario" onClick={() => onClasificar('CONTROL_INVENTARIO')} className="grid h-8 w-8 place-items-center rounded-lg border border-blue-300 bg-blue-50 text-blue-700 shadow-sm transition hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-300 cursor-pointer">
            <ClipboardCheck size={15} />
          </button>
          {row.item.clasificacionPreservacion === 'REQUIERE' && (
            <button type="button" title="Abrir protocolo" onClick={() => onIniciarProtocolo(row.item.id)} className="grid h-8 w-8 place-items-center rounded-lg border border-violet-300 bg-violet-50 text-violet-700 shadow-sm transition hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/30 dark:text-violet-300 cursor-pointer">
              <PlayCircle size={15} />
            </button>
          )}
        </div>
      );
    }
    return (
      <div className={wrapClass}>
        <Button size="sm" variant="confirm" icon={CheckCircle2} onClick={() => onClasificar('REQUIERE')}>Requiere preservación</Button>
        <Button size="sm" variant="secondary" icon={XCircle} onClick={() => onClasificar('NO_REQUIERE')}>No requiere</Button>
        <Button size="sm" variant="secondary" icon={ClipboardCheck} onClick={() => onClasificar('CONTROL_INVENTARIO')}>Control de inventario</Button>
        {mode === 'materiales' && row.item.clasificacionPreservacion === 'REQUIERE' && (
          <Button size="sm" variant="ghost" icon={PlayCircle} onClick={() => onIniciarProtocolo(row.item.id)}>Abrir protocolo</Button>
        )}
      </div>
    );
  }

  if (mode === 'en-proceso') {
    if (tableCompact) {
      return (
        <div className="flex min-w-[128px] flex-col items-stretch gap-1.5">
          <Button size="sm" variant="primary" icon={PlayCircle} onClick={() => onIniciarProtocolo(row.item.id)} className="w-full">
            {row.estado === 'Sin registro' ? 'Iniciar protocolo' : 'Continuar protocolo'}
          </Button>
          <Button size="sm" variant="secondary" icon={Eye} onClick={() => onVerHistorial(row.item.id)} className="w-full">Ver</Button>
          {canClassify && (
            <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onClasificar('NO_REQUIERE')} className="w-full leading-tight">
              Corregir a "No requiere"
            </Button>
          )}
        </div>
      );
    }
    return (
      <div className={wrapClass}>
        <Button size="sm" variant="primary" icon={PlayCircle} onClick={() => onIniciarProtocolo(row.item.id)}>
          {row.estado === 'Sin registro' ? 'Iniciar protocolo' : 'Continuar protocolo'}
        </Button>
        <Button size="sm" variant="secondary" icon={Eye} onClick={() => onVerHistorial(row.item.id)}>Ver</Button>
        {canClassify && (
          <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onClasificar('NO_REQUIERE')}>Corregir a "No requiere"</Button>
        )}
      </div>
    );
  }

  // finalizados / vencidos
  if (tableCompact) {
    return (
      <div className="flex min-w-[128px] flex-col items-stretch gap-1.5">
        {mode === 'vencidos' ? (
          <Button size="sm" variant="danger" icon={PlayCircle} onClick={() => onIniciarProtocolo(row.item.id)} className="w-full">Registrar chequeo</Button>
        ) : (
          <Button size="sm" variant="primary" icon={FileText} onClick={() => onIniciarProtocolo(row.item.id)} className="w-full">Ver protocolo completo</Button>
        )}
        <Button size="sm" variant="secondary" icon={Eye} onClick={() => onVerHistorial(row.item.id)} className="w-full">Ver historial de fotos</Button>
        {canClassify && (
          <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onClasificar('NO_REQUIERE')} className="w-full leading-tight">
            Corregir a "No requiere"
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className={wrapClass}>
      {mode === 'vencidos' ? (
        <Button size="sm" variant="danger" icon={PlayCircle} onClick={() => onIniciarProtocolo(row.item.id)}>Registrar chequeo</Button>
      ) : (
        <Button size="sm" variant="primary" icon={FileText} onClick={() => onIniciarProtocolo(row.item.id)}>Ver protocolo completo</Button>
      )}
      <Button size="sm" variant="secondary" icon={Eye} onClick={() => onVerHistorial(row.item.id)}>Ver historial de fotos</Button>
      {canClassify && (
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onClasificar('NO_REQUIERE')}>Corregir a "No requiere"</Button>
      )}
    </div>
  );
}
