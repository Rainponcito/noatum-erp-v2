import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { ChevronRight, ArrowDownToLine, Upload, Settings, Boxes, Warehouse, PackageCheck, TriangleAlert, ShieldCheck, MapPin, Trash2, AlignLeft, AlignCenter, AlignRight, PanelTop } from 'lucide-react';
import PaintBucketButton from '@/components/ui/PaintBucketButton';
import TextInput from '@/components/ui/TextInput';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import ColumnSelector from '@/components/ui/ColumnSelector';
import Card from '@/components/ui/Card';
import SwipeableRow from '@/components/ui/SwipeableRow';
import SearchInput from '@/components/ui/SearchInput';
import PageHeader from '@/components/ui/PageHeader';
import Modal from '@/components/ui/Modal';
import ItemsGrid from './ItemsGrid';
import ItemDetailModal from './ItemDetailModal';
import ItemEditModal from './ItemEditModal';
import EditarCantidadModal from './EditarCantidadModal';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import {
  computeStock,
  computeEstadoStock,
  formatDias,
  formatDisplay,
  displayNoatumCode,
  fuzzyIncludes,
} from '@/lib/helpers';
import { DEFAULT_HEADERS, STOCK_STYLES, STATUS_ORDER, PAINT_PALETTE } from '@/lib/constants';
import { useDebouncedValue } from '@/lib/hooks';
import { exportMaterialesXlsx, parseMaterialesXlsx } from '@/lib/excel/materialesExcel';
import { MODULE_ACCESS, hasAdminAccess, canAccessModule } from '@/lib/permissions';
import { useQuickActionContext } from '@/components/ui/QuickActionContext';

const EDITABLE_IMPORT_FIELDS = ['guia', 'descripcion', 'proveedor', 'tag', 'itemCode', 'ordenCompra', 'ubicacion', 'unidad', 'custodia', 'observaciones'];

function ItemsView({
  statuses = [],
  movimientos = [],
  ejecuciones = [],
  catalogos,
  onEditItem,
  onPaintItems,
  onAjustarStock,
  onEditMovimiento,
  onAddCatalogo,
  customHeaders = {},
  onOpenHeadersConfig,
  exportToExcel,
  validaciones,
  onDeleteItem,
  onDeleteItemsBulk,
  deletingId,
  user,
  refreshData,
  showToast,
}) {
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [stockDetailOpen, setStockDetailOpen] = useState(false);
  const [editStockMovTarget, setEditStockMovTarget] = useState(null); // { item, tipo }
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [searchDraft, setSearchDraft] = useState('');
  const query = useDebouncedValue(searchDraft, 250);
  const [density, setDensity] = useState('standard');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setDensity(localStorage.getItem('noatum_cell_density') || 'standard');
      const handleDensity = () => {
        setDensity(localStorage.getItem('noatum_cell_density') || 'standard');
      };
      window.addEventListener('noatum_density_changed', handleDensity);
      return () => window.removeEventListener('noatum_density_changed', handleDensity);
    }
  }, []);

  const handleSearchChange = (e) => {
    setSearchDraft(e.target.value);
  };

  const [filterEstado, setFilterEstado] = useState('Todos');
  const [filterUbicacion, setFilterUbicacion] = useState('Todos');
  const [filterColor, setFilterColor] = useState('Todos');
  const [columnFilters, setColumnFilters] = useState({});
  const [sortKey, setSortKey] = useState('estado');
  const [sortDir, setSortDir] = useState('asc');
  const [detailItem, setDetailItem] = useState(null);
  const [editing, setEditing] = useState(null);
  const [mounted, setMounted] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const bulkDeleteCodes = useMemo(() => selectedIds.map(id => {
    const found = statuses.find(s => s.item.id === id);
    return displayNoatumCode(found?.item);
  }).filter(Boolean), [selectedIds, statuses]);

  const handleBulkDelete = () => setBulkDeleteOpen(true);

  const confirmBulkDelete = async () => {
    if (bulkDeleting || !onDeleteItemsBulk) return;
    setBulkDeleting(true);
    try {
      await onDeleteItemsBulk(selectedIds);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  // useMemo (no un array literal suelto): allColumns alimenta a
  // gridColumns → handleExport → el useEffect que registra la acción
  // rápida (setQuickAction). Sin memoizar, cada render creaba una
  // referencia nueva que encadenaba hasta volver a llamar setQuickAction
  // en cada render → bucle infinito (React error #185, "Maximum update
  // depth exceeded") que reventaba la pantalla.
  const allColumns = useMemo(() => [
    { key: 'id', label: customHeaders.id || DEFAULT_HEADERS.id },
    { key: 'guia', label: customHeaders.guia || DEFAULT_HEADERS.guia },
    { key: 'descripcion', label: customHeaders.descripcion || DEFAULT_HEADERS.descripcion },
    { key: 'proveedor', label: customHeaders.proveedor || DEFAULT_HEADERS.proveedor },
    { key: 'tag', label: customHeaders.tag || DEFAULT_HEADERS.tag },
    { key: 'itemCode', label: customHeaders.itemCode || DEFAULT_HEADERS.itemCode },
    { key: 'ordenCompra', label: customHeaders.ordenCompra || DEFAULT_HEADERS.ordenCompra },
    { key: 'ubicacion', label: customHeaders.ubicacion || DEFAULT_HEADERS.ubicacion },
    { key: 'custodia', label: customHeaders.custodia || DEFAULT_HEADERS.custodia },
    { key: 'observaciones', label: customHeaders.observaciones || DEFAULT_HEADERS.observaciones },
    { key: 'stockInicial', label: customHeaders.stockInicial || DEFAULT_HEADERS.stockInicial },
    { key: 'egreso', label: customHeaders.egreso || DEFAULT_HEADERS.egreso },
    { key: 'stock', label: customHeaders.stock || DEFAULT_HEADERS.stock || "STOCK" },
    { key: 'unidad', label: customHeaders.unidad || DEFAULT_HEADERS.unidad },
    { key: 'estadoStock', label: customHeaders.estadoStock || DEFAULT_HEADERS.estadoStock },
    { key: 'estado', label: customHeaders.estadoPreservacion || DEFAULT_HEADERS.estadoPreservacion },
    { key: 'dias', label: customHeaders.proximoCheck || DEFAULT_HEADERS.proximoCheck }
  ], [customHeaders]);

  const [visibleColumns, setVisibleColumns] = useState(['id', 'guia', 'descripcion', 'proveedor', 'tag', 'ordenCompra', 'ubicacion', 'stockInicial', 'egreso', 'stock', 'estadoStock', 'estado', 'dias']);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem('noatum_visible_cols_items');
    if (stored) {
      try { setVisibleColumns(JSON.parse(stored)); } catch (err) {}
    }
  }, []);

  useEffect(() => {
    if (mounted) {
      localStorage.setItem('noatum_visible_cols_items', JSON.stringify(visibleColumns));
    }
  }, [visibleColumns, mounted]);

  // Ancho (px) inicial de cada columna en la grilla — equivalentes a los
  // w-* de Tailwind que tenía la tabla vieja. El usuario puede arrastrar el
  // borde de cualquier columna para cambiarlo (igual que Excel); el ancho
  // final queda en localStorage, igual que las columnas visibles.
  const DEFAULT_COL_WIDTHS = {
    id: 130, guia: 110, descripcion: 340, proveedor: 170, tag: 150,
    itemCode: 150, ordenCompra: 110, ubicacion: 140, custodia: 140, observaciones: 220,
    stockInicial: 100, egreso: 100, stock: 100, unidad: 90, estadoStock: 130, estado: 140, dias: 200,
  };
  const [columnWidths, setColumnWidths] = useState(DEFAULT_COL_WIDTHS);
  const [columnOrder, setColumnOrder] = useState(allColumns.map((c) => c.key));

  useEffect(() => {
    const storedWidths = localStorage.getItem('noatum_col_widths_items');
    if (storedWidths) {
      try { setColumnWidths((prev) => ({ ...prev, ...JSON.parse(storedWidths) })); } catch (err) {}
    }
    const storedOrder = localStorage.getItem('noatum_col_order_items');
    if (storedOrder) {
      try { setColumnOrder(JSON.parse(storedOrder)); } catch (err) {}
    }
  }, []);

  useEffect(() => {
    if (mounted) localStorage.setItem('noatum_col_widths_items', JSON.stringify(columnWidths));
  }, [columnWidths, mounted]);

  useEffect(() => {
    if (mounted) localStorage.setItem('noatum_col_order_items', JSON.stringify(columnOrder));
  }, [columnOrder, mounted]);

  // El orden guardado puede quedar desactualizado si se agrega una columna
  // nueva más adelante — se completa al final con cualquier key que falte,
  // así nunca desaparece una columna por un localStorage viejo.
  const orderedKeys = useMemo(() => {
    const known = allColumns.map((c) => c.key);
    const fromStorage = columnOrder.filter((k) => known.includes(k));
    const missing = known.filter((k) => !fromStorage.includes(k));
    return [...fromStorage, ...missing];
  }, [columnOrder, allColumns]);

  const gridColumns = useMemo(() => orderedKeys
    .filter((k) => visibleColumns.includes(k))
    .map((k) => {
      const col = allColumns.find((c) => c.key === k);
      return { key: col.key, label: col.label, width: columnWidths[k] || 140 };
    }), [orderedKeys, visibleColumns, allColumns, columnWidths]);

  const handleGridColumnResize = (key, newWidth) => {
    setColumnWidths((prev) => ({ ...prev, [key]: Math.round(newWidth) }));
  };

  const handleGridColumnMoved = (startIndex, endIndex) => {
    setColumnOrder((prev) => {
      const visibleOrdered = gridColumns.map((c) => c.key);
      const moved = [...visibleOrdered];
      const [item] = moved.splice(startIndex, 1);
      moved.splice(endIndex, 0, item);
      // Reconstruye el orden completo (incluidas las columnas ocultas)
      // reemplazando solo el tramo de las visibles, en su nueva secuencia.
      const full = [...orderedKeys];
      const visibleSet = new Set(visibleOrdered);
      let cursor = 0;
      return full.map((k) => (visibleSet.has(k) ? moved[cursor++] : k));
    });
  };

  const handleGridEditField = (item, field, value) => {
    onEditItem(item.id, { ...item, [field]: value });
  };

  const handleGridDeleteRequest = (itemId) => {
    const found = statuses.find((s) => s.item.id === itemId);
    if (found) setDeleteTarget(found.item);
  };

  // Barra de formato tipo Excel (alinear texto, tamaño de letra) y "bote
  // de pintura": resaltado manual de filas seleccionadas, puramente
  // visual y solo en este navegador (no se guarda en la base ni lo ven
  // otros usuarios) — mismo concepto que ya existe en el modo
  // "materiales" de Centro de Preservación (CentroPreservacionLista.jsx).
  const [align, setAlign] = useState('center');
  const [headerAlign, setHeaderAlign] = useState('left');
  const fontSize = 'md';

  useEffect(() => {
    const storedAlign = localStorage.getItem('noatum_align_items');
    if (storedAlign) setAlign(storedAlign);
    const storedHeaderAlign = localStorage.getItem('noatum_header_align_items');
    if (storedHeaderAlign) setHeaderAlign(storedHeaderAlign);
  }, []);

  useEffect(() => {
    if (mounted) localStorage.setItem('noatum_align_items', align);
  }, [align, mounted]);

  useEffect(() => {
    if (mounted) localStorage.setItem('noatum_header_align_items', headerAlign);
  }, [headerAlign, mounted]);
  // El bote de pintura antes era puramente local (useState, se perdía al
  // recargar y no lo veían otros dispositivos) — ahora el color vive en
  // items.paintColor (ver /api/items/paint) y llega sincronizado por el
  // mismo canal de Realtime que el resto del item, así que acá solo se
  // deriva del dato ya sincronizado en vez de mantener un estado propio.
  const paintedColors = useMemo(() => {
    const map = {};
    for (const s of statuses) {
      if (s.item.paintColor) map[s.item.id] = s.item.paintColor;
    }
    return map;
  }, [statuses]);
  const handlePaint = (colorKey) => {
    if (!selectedIds.length) return;
    onPaintItems?.(selectedIds, colorKey);
  };
  const clearPaint = () => {
    const paintedIds = Object.keys(paintedColors);
    if (!paintedIds.length) return;
    onPaintItems?.(paintedIds, null);
  };

  const handleColumnFiltersChange = (key, selected) => {
    setColumnFilters((prev) => ({ ...prev, [key]: selected }));
  };
  const handleSortChange = (key, dir) => {
    setSortKey(key);
    setSortDir(dir);
  };

  const enriched = useMemo(() => statuses.map((s) => {
    const stockInfo = computeStock(s.item.id, movimientos);
    return { ...s, stockInfo, estadoStock: computeEstadoStock(stockInfo.actual, stockInfo.entradas) };
  }), [statuses, movimientos]);

  const uniqueValuesForCol = useMemo(() => {
    const keys = allColumns.map(c => c.key);
    const map = {};
    for (const key of keys) {
      const set = new Set();
      for (const s of enriched) {
        let cellVal = '';
        if (key === 'id') cellVal = String(displayNoatumCode(s.item));
        else if (key === 'stock') cellVal = String(s.stockInfo.actual);
        else if (key === 'stockInicial') cellVal = String(s.stockInfo.entradas);
        else if (key === 'egreso') cellVal = String(s.stockInfo.salidas);
        else if (key === 'estadoStock') cellVal = String(s.estadoStock);
        else if (key === 'dias') cellVal = s.fechaProxima ? `${formatDisplay(s.fechaProxima)} (${formatDias(s.dias)})` : '—';
        else if (key === 'estado') cellVal = String(s.estado);
        else cellVal = String(s.item[key] || '');
        set.add(cellVal);
      }
      map[key] = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return map;
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = query.trim();
    let list = enriched.filter((s) => {
      // fuzzyIncludes ignora tildes, mayúsculas, guiones y espacios — así
      // "ntm000123" o "ntm 000123" encuentran "NTM-000123" igual que un
      // buscador de verdad, no solo una coincidencia exacta de texto.
      if (q && !(fuzzyIncludes(s.item.descripcion, q) || fuzzyIncludes(displayNoatumCode(s.item), q) ||
        fuzzyIncludes(s.item.tag, q) || fuzzyIncludes(s.item.proveedor, q) ||
        fuzzyIncludes(s.item.recepcionCodigo, q) || fuzzyIncludes(s.item.guia, q) ||
        fuzzyIncludes(s.item.itemCode, q) || fuzzyIncludes(s.item.ubicacion, q))) return false;
      if (filterEstado !== 'Todos') {
        if (filterEstado === 'Sin Protocolo') {
          if (s.estado !== 'Sin registro' && s.estado !== 'No aplica') return false;
        } else {
          if (s.estado !== filterEstado) return false;
        }
      }
      if (filterUbicacion !== 'Todos' && s.item.ubicacion !== filterUbicacion) return false;
      if (filterColor !== 'Todos') {
        if (filterColor === 'Sin color') { if (s.item.paintColor) return false; }
        else if (s.item.paintColor !== filterColor) return false;
      }

      // Apply column-specific checklist filters
      for (const [key, selectedList] of Object.entries(columnFilters)) {
        if (!selectedList || selectedList.length === 0) continue;
        let cellVal = '';
        if (key === 'id') cellVal = String(displayNoatumCode(s.item));
        else if (key === 'stock') cellVal = String(s.stockInfo.actual);
        else if (key === 'stockInicial') cellVal = String(s.stockInfo.entradas);
        else if (key === 'egreso') cellVal = String(s.stockInfo.salidas);
        else if (key === 'estadoStock') cellVal = String(s.estadoStock);
        else if (key === 'dias') cellVal = s.fechaProxima ? `${formatDisplay(s.fechaProxima)} (${formatDias(s.dias)})` : '—';
        else if (key === 'estado') cellVal = String(s.estado);
        else cellVal = String(s.item[key] || '');

        if (!selectedList.includes(cellVal)) return false;
      }

      return true;
    });
    
    const dir = sortDir === 'asc' ? 1 : -1;
    list = [...list].sort((a, b) => {
      if (sortKey === 'id') {
        const valA = a.item.codigoNoatum || '';
        const valB = b.item.codigoNoatum || '';
        return valA.localeCompare(valB, undefined, { numeric: true }) * dir;
      }
      if (sortKey === 'descripcion') return (a.item.descripcion || '').localeCompare(b.item.descripcion || '') * dir;
      if (sortKey === 'proveedor') return (a.item.proveedor || '').localeCompare(b.item.proveedor || '') * dir;
      if (sortKey === 'tag') return (a.item.tag || '').localeCompare(b.item.tag || '') * dir;
      if (sortKey === 'itemCode') return (a.item.itemCode || '').localeCompare(b.item.itemCode || '') * dir;
      if (sortKey === 'guia') return (a.item.guia || '').localeCompare(b.item.guia || '') * dir;
      if (sortKey === 'ordenCompra') return (a.item.ordenCompra || '').localeCompare(b.item.ordenCompra || '') * dir;
      if (sortKey === 'unidad') return (a.item.unidad || '').localeCompare(b.item.unidad || '') * dir;
      if (sortKey === 'ubicacion') return (a.item.ubicacion || '').localeCompare(b.item.ubicacion || '') * dir;
      if (sortKey === 'stock') return (a.stockInfo.actual - b.stockInfo.actual) * dir;
      if (sortKey === 'stockInicial') return (a.stockInfo.entradas - b.stockInfo.entradas) * dir;
      if (sortKey === 'egreso') return (a.stockInfo.salidas - b.stockInfo.salidas) * dir;
      if (sortKey === 'estadoStock') return (a.estadoStock || '').localeCompare(b.estadoStock || '') * dir;
      if (sortKey === 'estado') return (STATUS_ORDER.indexOf(a.estado) - STATUS_ORDER.indexOf(b.estado)) * dir;
      if (sortKey === 'dias') return ((a.dias ?? 9999) - (b.dias ?? 9999)) * dir;
      return 0;
    });
    return list;
  }, [enriched, query, filterEstado, filterUbicacion, filterColor, columnFilters, sortKey, sortDir]);

  const selectedAllVisible = filtered.length > 0 && filtered.every((s) => selectedIds.includes(s.item.id));
  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => selectedAllVisible
      ? prev.filter((id) => !filtered.some((s) => s.item.id === id))
      : Array.from(new Set([...prev, ...filtered.map((s) => s.item.id)])));
  };

  // Sumar 105 m² + 30 cajas + 8 unidades en un solo número ("163 unidades
  // consolidadas") no significa nada — cada material tiene su propia
  // unidad de medida (M2, UN, CAJAS, MTS...) y mezclarlas da un total sin
  // sentido real. Se agrupa por unidad en vez de sumarlas todas juntas.
  const summary = useMemo(() => {
    const porUnidad = new Map();
    for (const row of enriched) {
      const cantidad = Math.max(0, Number(row.stockInfo.actual || 0));
      if (cantidad <= 0) continue;
      const unidad = (row.item.unidad || 'UN').trim().toUpperCase() || 'UN';
      const prev = porUnidad.get(unidad) || { total: 0, materiales: 0 };
      porUnidad.set(unidad, { total: prev.total + cantidad, materiales: prev.materiales + 1 });
    }
    const stockPorUnidad = Array.from(porUnidad.entries())
      .map(([unidad, { total, materiales }]) => ({ unidad, total, materiales }))
      .sort((a, b) => b.total - a.total);
    return {
      materiales: enriched.length,
      stockPorUnidad,
      criticos: enriched.filter((row) => row.estadoStock === 'Crítico' || row.estadoStock === 'Sin stock').length,
      preservacion: enriched.filter((row) => row.estado === 'Atrasado' || row.estado === 'Próximo').length,
    };
  }, [enriched]);

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [query, filterEstado, filterUbicacion, columnFilters]);

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;

  const paginated = useMemo(() => {
    return filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  }, [filtered, currentPage]);

  const ubicaciones = useMemo(() => {
    const set = new Set(statuses.map((s) => s.item.ubicacion).filter(Boolean));
    return ['Todos', ...Array.from(set)];
  }, [statuses]);

  // Excel real (.xlsx con SheetJS), no el HTML-disfrazado-de-.xls de
  // exportToExcel (lib/helpers.js) — este archivo se puede reabrir,
  // editar y volver a importar (ver handleImportExcel) para actualizar
  // varios materiales a la vez, el flujo que hace sentir a esta vista
  // como una planilla nativa de verdad.
  // Si hay filas seleccionadas, exporta solo esas — el "seleccionar y
  // exportar" tipo Excel que se pidió. Sin selección, exporta todo lo
  // filtrado (comportamiento de siempre).
  const handleExport = useCallback(() => {
    const base = selectedIds.length ? filtered.filter((s) => selectedIds.includes(s.item.id)) : filtered;
    const rows = base.map((s) => ({
      id: s.item.id,
      values: Object.fromEntries(gridColumns.map((c) => {
        if (c.key === 'id') return [c.key, displayNoatumCode(s.item)];
        if (c.key === 'stock') return [c.key, s.stockInfo.actual];
        if (c.key === 'stockInicial') return [c.key, s.stockInfo.entradas];
        if (c.key === 'egreso') return [c.key, s.stockInfo.salidas];
        if (c.key === 'dias') return [c.key, s.fechaProxima ? `${formatDisplay(s.fechaProxima)} (${formatDias(s.dias)})` : '—'];
        if (c.key === 'estadoStock') return [c.key, s.estadoStock];
        if (c.key === 'estado') return [c.key, s.estado];
        return [c.key, s.item[c.key] || ''];
      })),
    }));
    exportMaterialesXlsx({ rows, columns: gridColumns, filename: 'noatum_materiales_inventario.xlsx' });
  }, [selectedIds, filtered, gridColumns]);

  const importInputRef = useRef(null);
  const [importing, setImporting] = useState(false);

  const { setQuickAction } = useQuickActionContext();
  useEffect(() => {
    setQuickAction({
      key: 'items',
      actions: [
        { label: 'Importar Excel', icon: Upload, tone: 'primary', onClick: () => importInputRef.current?.click() },
        { label: 'Exportar Excel', icon: ArrowDownToLine, tone: 'primary', onClick: handleExport },
      ],
    });
    return () => setQuickAction(null);
  }, [handleExport, setQuickAction]);

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    try {
      const parsedRows = await parseMaterialesXlsx(file, gridColumns);
      let updated = 0;
      let unchanged = 0;
      let notFound = 0;
      let failed = 0;
      for (const row of parsedRows) {
        const found = statuses.find((s) => s.item.id === row.id);
        if (!found) { notFound++; continue; }
        const changes = {};
        for (const field of EDITABLE_IMPORT_FIELDS) {
          if (!(field in row.values)) continue;
          const nextVal = row.values[field];
          if ((found.item[field] || '') !== nextVal) changes[field] = nextVal;
        }
        if (!Object.keys(changes).length) { unchanged++; continue; }
        const ok = await onEditItem(found.item.id, { ...found.item, ...changes }, { silent: true });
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

  const selectedStatus = filtered.find(s => s.item.id === detailItem);
  const selectedExecs = useMemo(() => selectedStatus ? ejecuciones.filter(e => e.itemId === selectedStatus.item.id) : [], [selectedStatus, ejecuciones]);
  const selectedMovs = useMemo(() => selectedStatus ? movimientos.filter(m => m.itemId === selectedStatus.item.id) : [], [selectedStatus, movimientos]);

  const thresholdRule = (validaciones || []).find(r => r.id === 'stock_minimo_alerta');
  const threshold = thresholdRule ? Number(thresholdRule.valor) : 5;

  return (
    <div className="space-y-5 font-sans animate-fade-in">
      <PageHeader
        eyebrow="Control maestro de bodega"
        title="Materiales y stock"
        subtitle="Consulta el inventario consolidado, estado de preservación y trazabilidad de cada material desde una sola vista."
        actions={
          <>
            {/* Button trae "inline-flex" fijo en su propia className —
                pasarle "hidden" por afuera no le gana (misma
                especificidad CSS), por eso acá el "hidden md:*" va en el
                <div> que envuelve a cada botón, no en el Button mismo. */}
            <div className="hidden md:block"><ColumnSelector columns={allColumns} visibleColumns={visibleColumns} onChange={setVisibleColumns} /></div>
            <div className="hidden md:block"><Button variant="secondary" size="md" icon={Settings} onClick={onOpenHeadersConfig}>Configurar tabla</Button></div>
            <div className="hidden md:block"><Button variant="secondary" size="md" icon={Upload} loading={importing} onClick={() => importInputRef.current?.click()}>Importar Excel</Button></div>
            <input ref={importInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImportFile} />
            <div className="hidden md:block"><Button variant="primary" size="md" icon={ArrowDownToLine} onClick={handleExport}>Exportar Excel</Button></div>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="erp-stat-card text-blue-600 dark:text-blue-400">
            <div className="flex items-center justify-between gap-3"><span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Materiales</span><Boxes size={18} /></div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">{summary.materiales.toLocaleString('es-CL')}</p>
            <p className="mt-1 text-[11px] text-slate-500">Registros únicos activos</p>
          </div>
          <button
            type="button"
            onClick={() => setStockDetailOpen(true)}
            className="erp-stat-card text-emerald-600 dark:text-emerald-400 w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          >
            <div className="flex items-center justify-between gap-3"><span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Stock disponible</span><PackageCheck size={18} /></div>
            {summary.stockPorUnidad.length === 0 ? (
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">0</p>
            ) : (
              <p className="mt-2 text-2xl font-extrabold tabular-nums leading-tight text-slate-950 dark:text-white truncate">
                {summary.stockPorUnidad[0].total.toLocaleString('es-CL')} <span className="text-xs font-bold text-slate-500">{summary.stockPorUnidad[0].unidad}</span>
              </p>
            )}
            <p className="mt-1 flex items-center gap-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
              {summary.stockPorUnidad.length > 1 ? `+${summary.stockPorUnidad.length - 1} unidad(es) más — ver detalle` : 'Ver detalle'}
              <ChevronRight size={12} />
            </p>
          </button>
          <div className="erp-stat-card text-rose-600 dark:text-rose-400">
            <div className="flex items-center justify-between gap-3"><span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Stock crítico</span><TriangleAlert size={18} /></div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">{summary.criticos}</p>
            <p className="mt-1 text-[11px] text-slate-500">Sin stock o bajo mínimo</p>
          </div>
          <div className="erp-stat-card text-amber-600 dark:text-amber-400">
            <div className="flex items-center justify-between gap-3"><span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Atención preservación</span><ShieldCheck size={18} /></div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">{summary.preservacion}</p>
            <p className="mt-1 text-[11px] text-slate-500">Próximos o vencidos</p>
          </div>
        </div>
      </PageHeader>

      <div data-tour="materiales-buscar" className="rounded-2xl border border-slate-200 bg-white p-3 shadow-premium-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <SearchInput
            value={searchDraft}
            onChange={handleSearchChange}
            onClear={() => setSearchDraft('')}
            placeholder="Buscar código, recepción, guía, descripción, TAG o proveedor…"
            className="w-full xl:max-w-md"
            inputClassName="text-xs font-semibold bg-white dark:bg-slate-900/50"
          />
          <div className="flex flex-1 flex-wrap items-center gap-3.5 w-full">

            {/* Ubicación select con Icono a la izquierda */}
            <div className="relative min-w-[180px]">
              <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500 dark:text-emerald-400 shrink-0" strokeWidth={2.2} />
              <select 
                value={filterUbicacion} 
                onChange={(e) => setFilterUbicacion(e.target.value)}
                className="pl-9 pr-8 w-full min-h-[34px] rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-705 dark:text-slate-200 outline-none cursor-pointer focus:ring-1 focus:ring-blue-500/50 appearance-none"
              >
                {ubicaciones.map((u) => <option key={u} value={u} className="dark:bg-slate-950">{u === 'Todos' ? 'Todas las ubicaciones' : u}</option>)}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
              </div>
            </div>

            {/* Estado Preservación como Segmented Toggle Premium */}
            <div className="flex max-w-full overflow-x-auto rounded-lg bg-slate-100 dark:bg-slate-850 border border-slate-200 dark:border-slate-800/80 p-0.5 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable]" role="group">
              {['Todos', 'Atrasado', 'Próximo', 'En Plazo', 'Sin Protocolo'].map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setFilterEstado(e)}
                  className={`shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-bold transition-all rounded-md cursor-pointer ${
                    filterEstado === e
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>

            {/* Filtrar por color del bote de pintura — mismo criterio que
                Ubicación (select nativo), con un puntito del color elegido
                a la izquierda en vez del ícono de mapa. */}
            <div className="relative min-w-[170px]">
              <span
                className="absolute left-3 top-1/2 h-3 w-3 -translate-y-1/2 shrink-0 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/10"
                style={{ backgroundColor: PAINT_PALETTE.find((c) => c.key === filterColor)?.swatch || '#cbd5e1' }}
              />
              <select
                value={filterColor}
                onChange={(e) => setFilterColor(e.target.value)}
                className="pl-9 pr-8 w-full min-h-[34px] rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-705 dark:text-slate-200 outline-none cursor-pointer focus:ring-1 focus:ring-blue-500/50 appearance-none"
              >
                <option value="Todos" className="dark:bg-slate-950">Todos los colores</option>
                <option value="Sin color" className="dark:bg-slate-950">Sin color</option>
                {PAINT_PALETTE.map((c) => (
                  <option key={c.key} value={c.key} className="dark:bg-slate-950">{c.label}</option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
              </div>
            </div>

            <span className="ml-auto text-xs font-bold text-slate-400 dark:text-slate-500">{filtered.length} de {statuses.length} materiales</span>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Warehouse} title="No se encontraron ítems" subtitle="Prueba ajustando los filtros de búsqueda y ubicación." />
      ) : (
        <>
          {/* Botones de acción masiva en la lista principal (solo Admin) */}
          {hasAdminAccess(user?.role) && selectedIds.length > 0 && (
            <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 rounded-xl animate-fade-in select-none max-w-max mb-2">
              <span className="text-xs font-bold text-rose-600 dark:text-rose-455">
                {selectedIds.length} seleccionado(s)
              </span>
              <Button 
                variant="danger" 
                size="sm" 
                icon={Trash2} 
                onClick={handleBulkDelete}
                className="bg-rose-600 hover:bg-rose-700 text-white font-extrabold flex items-center gap-1.5"
              >
                <span>Eliminar seleccionados ({selectedIds.length})</span>
              </Button>
            </div>
          )}
          {/* Vista Escritorio / Tablet: grilla tipo Excel. Los filtros por
              columna viven ahora en el propio encabezado de la grilla (el
              iconito que aparece al pasar el mouse, igual que el filtro
              nativo de Excel) — ver ItemsGrid (hasMenu/onHeaderMenuClick). */}
          <div className="hidden md:block space-y-2">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 px-2.5 py-2">
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900"
              >
                {selectedAllVisible ? 'Quitar selección' : 'Seleccionar visibles'}
              </button>

              <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 shrink-0" />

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
                    onClick={() => setAlign(key)}
                    className={`p-2 transition-colors ${align === key ? 'bg-primary-500/10 text-primary-500' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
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

              <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 shrink-0" />

              <PaintBucketButton
                disabled={!selectedIds.length}
                disabledClear={!Object.keys(paintedColors).length}
                onPaint={handlePaint}
                onClear={clearPaint}
              />

              <span className="ml-auto text-[11px] font-bold text-slate-400 dark:text-slate-500 shrink-0">
                {selectedIds.length > 0 ? `${selectedIds.length} seleccionada(s)` : 'Clic en el ícono del encabezado para filtrar/ordenar'}
              </span>
            </div>
            <ItemsGrid
              rows={filtered}
              columns={gridColumns}
              isAdmin={hasAdminAccess(user?.role)}
              canDeleteSingle={canAccessModule(user?.role, 'items')}
              threshold={threshold}
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
              onEditField={handleGridEditField}
              onOpenDetail={setDetailItem}
              onDeleteRequest={handleGridDeleteRequest}
              onColumnResize={handleGridColumnResize}
              onColumnMoved={handleGridColumnMoved}
              rowHeight={density === 'compact' ? 28 : density === 'relaxed' ? 44 : 34}
              align={align}
              fontSize={fontSize}
              headerAlign={headerAlign}
              paintedColors={paintedColors}
              uniqueValuesForCol={uniqueValuesForCol}
              columnFilters={columnFilters}
              onColumnFiltersChange={handleColumnFiltersChange}
              sortKey={sortKey}
              sortDir={sortDir}
              onSortChange={handleSortChange}
              onEditStockMov={onEditMovimiento && canAccessModule(user?.role, 'movimientos') ? (item, tipo) => setEditStockMovTarget({ item, tipo }) : undefined}
            />
          </div>

          {/* Vista Móvil: Tarjetas — deslizar a la izquierda revela
              "Eliminar" (mismo permiso que el botón de tacho explícito de
              arriba); mantener presionado marca/desmarca la casilla de
              selección sin tener que apuntarle al checkbox chico, como
              el long-press de selección de Fotos/Archivos en iOS. */}
          {/* pb-28: margen de seguridad al final de la lista para que el
              último ítem no quede tapado por el FAB ni el asistente de IA
              al scrollear hasta el fondo. */}
          <div className="block md:hidden space-y-3 pb-28">
            {paginated.map((s) => (
              <SwipeableRow
                key={s.item.id}
                className="rounded-2xl"
                disabled={!canAccessModule(user?.role, 'items')}
                actions={canAccessModule(user?.role, 'items') ? [
                  { label: 'Eliminar', icon: Trash2, tone: 'danger', onClick: () => setDeleteTarget(s.item) },
                ] : undefined}
                onLongPress={hasAdminAccess(user?.role) ? () => {
                  setSelectedIds(prev =>
                    prev.includes(s.item.id) ? prev.filter(id => id !== s.item.id) : [...prev, s.item.id]
                  );
                } : undefined}
              >
              <Card hoverable onClick={() => setDetailItem(s.item.id)} padding="p-4" className="cursor-pointer text-slate-800 dark:text-slate-100">
                {canAccessModule(user?.role, 'items') && (
                  <div className="flex items-center justify-between border-b border-slate-105 dark:border-slate-800/80 pb-2 mb-2" onClick={(e) => e.stopPropagation()}>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-550 uppercase tracking-wider">Acciones</span>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setDeleteTarget(s.item)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-650 transition"
                        title="Eliminar material"
                      >
                        <Trash2 size={14} />
                      </button>
                      {hasAdminAccess(user?.role) && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(s.item.id)}
                          onChange={() => {
                            setSelectedIds(prev =>
                              prev.includes(s.item.id)
                                ? prev.filter(id => id !== s.item.id)
                                : [...prev, s.item.id]
                            );
                          }}
                          className="w-4 h-4 rounded border-slate-350 dark:border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
                        />
                      )}
                    </div>
                  </div>
                )}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-mono font-bold text-slate-400 dark:text-slate-550">{displayNoatumCode(s.item)}</p>
                    <p className="mt-0.5 text-sm font-bold text-slate-800 dark:text-slate-200 leading-snug">{s.item.descripcion}</p>
                    {s.item.tag && <p className="text-[10px] text-slate-500 dark:text-slate-500 font-mono mt-0.5">TAG: {s.item.tag}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-sm font-extrabold">{s.stockInfo.actual} {s.item.unidad}</span>
                    <p className="text-[9px] font-bold text-slate-450 uppercase mt-0.5">{s.item.ubicacion}</p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80 pt-3">
                  <span className={`inline-block rounded-full border px-2 py-0.5 text-[9px] font-bold ${STOCK_STYLES[s.estadoStock].bg} ${STOCK_STYLES[s.estadoStock].text} ${STOCK_STYLES[s.estadoStock].border}`}>
                    {s.estadoStock}
                  </span>
                  <Badge status={s.estado} />
                </div>
              </Card>
              </SwipeableRow>
            ))}
          </div>

          {/* Controles de Paginación — solo la vista móvil de tarjetas los
              necesita; la grilla de escritorio muestra todas las filas
              filtradas con scroll virtualizado, sin paginar. */}
          {totalPages > 1 && (
            <div className="flex md:hidden items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-4 mt-4 select-none">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Página <strong>{currentPage}</strong> de <strong>{totalPages}</strong> ({filtered.length} ítems)
              </span>
              <div className="flex gap-2">
                <Button 
                  variant="secondary" 
                  size="sm" 
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                >
                  Anterior
                </Button>
                <Button 
                  variant="secondary" 
                  size="sm" 
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {selectedStatus && (
        <ItemDetailModal 
          open={!!detailItem} 
          onClose={() => setDetailItem(null)} 
          item={selectedStatus.item} 
          status={selectedStatus} 
          stockInfo={selectedStatus.stockInfo} 
          estadoStock={selectedStatus.estadoStock} 
          execs={selectedExecs} 
          movs={selectedMovs} 
          onEdit={() => { setEditing(selectedStatus.item); setDetailItem(null); }}
          onAjustarStock={onAjustarStock}
          onEditMovimiento={onEditMovimiento}
          user={user}
          onEvidenceChange={refreshData}
          showToast={showToast}
        />
      )}

      {editStockMovTarget && (
        <EditarCantidadModal
          open={!!editStockMovTarget}
          onClose={() => setEditStockMovTarget(null)}
          item={editStockMovTarget.item}
          tipo={editStockMovTarget.tipo}
          movimientos={movimientos.filter((m) => m.itemId === editStockMovTarget.item.id && m.tipo === editStockMovTarget.tipo)}
          onEditMovimiento={onEditMovimiento}
          showToast={showToast}
        />
      )}

      <ItemEditModal
        open={!!editing}
        onClose={() => setEditing(null)}
        catalogos={catalogos}
        onAddCatalogo={onAddCatalogo}
        item={editing}
        onSave={async (data) => { const ok = await onEditItem(editing.id, data); if (ok) setEditing(null); }}
      />

      <ConfirmDeleteModal
        open={!!deleteTarget}
        title="Eliminar material"
        confirmLabel="Eliminar material"
        deleting={!!deleteTarget && deletingId === deleteTarget.id}
        identificacion={deleteTarget ? [
          { label: 'Código Noatum', valor: displayNoatumCode(deleteTarget) },
          { label: 'Item Code', valor: deleteTarget.itemCode },
          { label: 'TAG', valor: deleteTarget.tag },
          { label: 'Descripción', valor: deleteTarget.descripcion },
        ] : []}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          const ok = await onDeleteItem(deleteTarget.id);
          if (ok) setDeleteTarget(null);
        }}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        tone="danger"
        title="Eliminar materiales seleccionados"
        description={`Se eliminarán ${selectedIds.length} material(es): ${bulkDeleteCodes.join(', ')}. Esta acción no se puede deshacer y fallará para los que tengan historial asociado.`}
        confirmLabel={`Eliminar ${selectedIds.length} material(es)`}
        loadingLabel="Eliminando…"
        loading={bulkDeleting}
        onConfirm={confirmBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />

      {stockDetailOpen && (
        <Modal open={stockDetailOpen} onClose={() => setStockDetailOpen(false)} title="Stock disponible por unidad de medida" subtitle="Cada unidad se cuenta por separado — sumar m², cajas y unidades juntas no tendría sentido.">
          {summary.stockPorUnidad.length === 0 ? (
            <EmptyState icon={PackageCheck} title="Sin stock disponible" subtitle="Ningún material tiene stock activo en este momento." />
          ) : (
            <div className="space-y-2.5 font-sans">
              {(() => {
                const max = summary.stockPorUnidad[0].total;
                return summary.stockPorUnidad.map(({ unidad, total, materiales }) => (
                  <div key={unidad} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">{unidad}</span>
                      <span className="font-mono text-xl font-extrabold tabular-nums text-slate-950 dark:text-white">{total.toLocaleString('es-CL')}</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400"
                        style={{ width: `${Math.max(4, Math.round((total / max) * 100))}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] font-semibold text-slate-450 dark:text-slate-500">
                      {materiales} material{materiales === 1 ? '' : 'es'} con esta unidad
                    </p>
                  </div>
                ));
              })()}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

export default React.memo(ItemsView);
