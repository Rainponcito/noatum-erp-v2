import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { PackagePlus, PackageMinus, ArrowDownToLine, Upload, Camera, Trash2, Pencil, ChevronRight, MapPin, User, Layers, Bot, AlignLeft, AlignCenter, AlignRight, PanelTop } from 'lucide-react';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import ColumnSelector from '@/components/ui/ColumnSelector';
import Card from '@/components/ui/Card';
import SwipeableRow from '@/components/ui/SwipeableRow';
import SearchInput from '@/components/ui/SearchInput';
import { useQuickActionContext } from '@/components/ui/QuickActionContext';
import PaintBucketButton from '@/components/ui/PaintBucketButton';
import MovimientosGrid from './MovimientosGrid';
import { formatDisplay, displayNoatumCode, fuzzyIncludes } from '@/lib/helpers';
import { DEFAULT_HEADERS, PAINT_PALETTE } from '@/lib/constants';
import Modal from '@/components/ui/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import PhotoGallery from '@/components/ui/PhotoGallery';
import EvidenceManager from '@/components/business/EvidenceManager';
import { useDebouncedValue } from '@/lib/hooks';
import { parseRecepcionLineasXlsx } from '@/lib/excel/recepcionesExcel';
import { ROLES } from '@/lib/permissions';

function MovimientoTipoView({
  tipo,
  movimientos = [],
  items = [],
  onOpenForm,
  onOpenNuevaRecepcion,
  onOpenRecepcionAssistant,
  onImportRecepcionExcel,
  onOpenImportarRecepcionesLote,
  onOpenImportarDespachos,
  emptyIcon: EmptyIcon,
  user, 
  customHeaders = {}, 
  stockTransitions = {}, 
  onEditMovimiento,
  onPaintMovimientos,
  onEditItem,
  onDeleteMovimiento,
  onOpenHeadersConfig,
  exportToExcel,
  validaciones,
  refreshData,
  showToast
}) {
  const [searchDraft, setSearchDraft] = useState('');
  const query = useDebouncedValue(searchDraft, 250);
  const [mounted, setMounted] = useState(false);
  const [density, setDensity] = useState('standard');
  const [photoViewer, setPhotoViewer] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const { setQuickAction } = useQuickActionContext();

  const confirmDeleteMovimiento = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const ok = await onDeleteMovimiento(deleteTarget.id);
      if (ok) setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const [filterUbicacion, setFilterUbicacion] = useState('Todos');
  const [filterUsuario, setFilterUsuario] = useState('Todos');
  const [filterColor, setFilterColor] = useState('Todos');

  const [columnFilters, setColumnFilters] = useState({});
  const [sortKey, setSortKey] = useState('fechaHora');
  const [sortDir, setSortDir] = useState('desc');

  useEffect(() => {
    setFilterUbicacion('Todos');
    setFilterUsuario('Todos');
  }, [tipo]);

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

  const itemsById = useMemo(() => Object.fromEntries(items.map((it) => [it.id, it])), [items]);

  const handleSearchChange = (e) => {
    setSearchDraft(e.target.value);
  };

  // useMemo (no un array literal suelto): esto alimenta, a través de
  // handleExport, al useEffect que registra la acción rápida más abajo
  // (setQuickAction). Sin memoizar, allColumns era una referencia nueva
  // en cada render → handleExport se recreaba en cada render → el efecto
  // se disparaba en cada render → setQuickAction volvía a renderizar el
  // componente → bucle infinito (React error #185, "Maximum update
  // depth exceeded"), reventando la pantalla con cualquier movimiento.
  const allColumns = useMemo(() => [
    { key: 'id', label: customHeaders.idMovimiento || DEFAULT_HEADERS.idMovimiento },
    { key: 'itemId', label: customHeaders.id || DEFAULT_HEADERS.id },
    { key: 'descripcion', label: customHeaders.descripcion || DEFAULT_HEADERS.descripcion },
    { key: 'proveedor', label: customHeaders.proveedor || DEFAULT_HEADERS.proveedor },
    { key: 'tag', label: customHeaders.tag || DEFAULT_HEADERS.tag },
    { key: 'itemCode', label: customHeaders.itemCode || DEFAULT_HEADERS.itemCode },
    { key: 'unidad', label: customHeaders.unidad || DEFAULT_HEADERS.unidad },
    { key: 'ubicacion', label: customHeaders.ubicacion || DEFAULT_HEADERS.ubicacion },
    { key: 'tipoResguardo', label: customHeaders.tipoResguardo || DEFAULT_HEADERS.tipoResguardo },
    { key: 'frecuencia', label: customHeaders.frecuencia || DEFAULT_HEADERS.frecuencia },
    { key: 'fechaHora', label: customHeaders.fecha || DEFAULT_HEADERS.fecha || "FECHA" },
    { key: 'usuario', label: customHeaders.usuario || DEFAULT_HEADERS.usuario },
    { key: 'cantidad', label: customHeaders.cantidad || DEFAULT_HEADERS.cantidad },
    { key: 'stockAnterior', label: customHeaders.stockAnterior || DEFAULT_HEADERS.stockAnterior },
    { key: 'stockResultante', label: customHeaders.stockResultante || DEFAULT_HEADERS.stockResultante },
    { key: 'guia', label: customHeaders.guia || DEFAULT_HEADERS.guia },
    { key: 'ordenCompra', label: customHeaders.ordenCompra || DEFAULT_HEADERS.ordenCompra },
    { key: 'fmr', label: customHeaders.fmr || DEFAULT_HEADERS.fmr },
    { key: 'pickingTicket', label: customHeaders.pickingTicket || DEFAULT_HEADERS.pickingTicket },
    { key: 'detalle', label: customHeaders.detalle || DEFAULT_HEADERS.detalle },
    { key: 'evidencia', label: customHeaders.evidencia || DEFAULT_HEADERS.evidencia }
  ], [customHeaders]);

  const defaultCols = tipo === 'Entrada'
    ? ['id', 'itemId', 'descripcion', 'fechaHora', 'cantidad', 'guia', 'ordenCompra', 'stockAnterior', 'stockResultante', 'evidencia']
    : ['id', 'itemId', 'descripcion', 'fechaHora', 'cantidad', 'fmr', 'pickingTicket', 'stockAnterior', 'stockResultante', 'evidencia'];

  const [visibleColumns, setVisibleColumns] = useState(defaultCols);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem(`noatum_visible_cols_mov_${tipo}`);
    if (stored) {
      try { setVisibleColumns(JSON.parse(stored)); } catch (err) {}
    }
  }, [tipo]);

  useEffect(() => {
    if (mounted) {
      localStorage.setItem(`noatum_visible_cols_mov_${tipo}`, JSON.stringify(visibleColumns));
    }
  }, [visibleColumns, tipo, mounted]);

  // Ancho/orden de columnas en la grilla — mismo patrón que ItemsView.jsx
  // (Materiales), con clave separada por tipo (Entrada/Salida) porque
  // cada uno muestra columnas distintas por defecto.
  const DEFAULT_COL_WIDTHS = {
    id: 110, itemId: 130, descripcion: 300, proveedor: 150, tag: 140, itemCode: 140,
    unidad: 80, ubicacion: 130, tipoResguardo: 140, frecuencia: 100, fechaHora: 160,
    usuario: 130, cantidad: 100, stockAnterior: 110, stockResultante: 110,
    guia: 110, ordenCompra: 110, fmr: 110, pickingTicket: 120, detalle: 220, evidencia: 130,
  };
  const [columnWidths, setColumnWidths] = useState(DEFAULT_COL_WIDTHS);
  const [columnOrder, setColumnOrder] = useState(allColumns.map((c) => c.key));
  const [selectedIds, setSelectedIds] = useState([]);
  const [align, setAlign] = useState('center');
  const [headerAlign, setHeaderAlign] = useState('left');
  const fontSize = 'md';

  useEffect(() => {
    const storedWidths = localStorage.getItem(`noatum_col_widths_mov_${tipo}`);
    if (storedWidths) { try { setColumnWidths((prev) => ({ ...prev, ...JSON.parse(storedWidths) })); } catch (err) {} }
    const storedOrder = localStorage.getItem(`noatum_col_order_mov_${tipo}`);
    if (storedOrder) { try { setColumnOrder(JSON.parse(storedOrder)); } catch (err) {} }
    const storedAlign = localStorage.getItem(`noatum_align_mov_${tipo}`);
    setAlign(storedAlign || 'center');
    const storedHeaderAlign = localStorage.getItem(`noatum_header_align_mov_${tipo}`);
    setHeaderAlign(storedHeaderAlign || 'left');
    setSelectedIds([]);
  }, [tipo]);

  useEffect(() => {
    if (mounted) localStorage.setItem(`noatum_align_mov_${tipo}`, align);
  }, [align, tipo, mounted]);
  useEffect(() => {
    if (mounted) localStorage.setItem(`noatum_header_align_mov_${tipo}`, headerAlign);
  }, [headerAlign, tipo, mounted]);

  useEffect(() => {
    if (mounted) localStorage.setItem(`noatum_col_widths_mov_${tipo}`, JSON.stringify(columnWidths));
  }, [columnWidths, tipo, mounted]);
  useEffect(() => {
    if (mounted) localStorage.setItem(`noatum_col_order_mov_${tipo}`, JSON.stringify(columnOrder));
  }, [columnOrder, tipo, mounted]);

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
      const full = [...orderedKeys];
      const visibleSet = new Set(visibleOrdered);
      let cursor = 0;
      return full.map((k) => (visibleSet.has(k) ? moved[cursor++] : k));
    });
  };

  const handleGridEditField = (mov, field, value) => {
    if (field === 'cantidad' && (!value || value <= 0)) {
      showToast?.('La cantidad debe ser un número positivo', 'error');
      return;
    }
    // "corregir un movimiento mal cargado" a pedido de un usuario: la
    // celda de fecha llega como texto libre en DD-MM-AAAA (lo que ya
    // mostraba la celda) — se valida y convierte a AAAA-MM-DD acá, antes
    // de mandarla; el servidor la vuelve a validar igual (nunca confiar
    // solo en la validación del cliente).
    if (field === 'fecha') {
      const datePart = String(value).trim().split(/\s+/)[0] || '';
      const match = datePart.match(/^(\d{2})-(\d{2})-(\d{4})$/);
      if (!match) {
        showToast?.('Fecha inválida — escríbela como DD-MM-AAAA', 'error');
        return;
      }
      const [, dd, mm, yyyy] = match;
      const day = Number(dd), month = Number(mm), year = Number(yyyy);
      if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) {
        showToast?.('Fecha inválida — revisa el día, mes y año', 'error');
        return;
      }
      onEditMovimiento(mov.id, { fecha: `${yyyy}-${mm}-${dd}` });
      return;
    }
    onEditMovimiento(mov.id, { [field]: value });
  };

  // Editar la ficha del material desde acá (descripción, proveedor, TAG,
  // item code, unidad, ubicación) — mismo camino que Materiales/Stock
  // (onEditItem/editItem), así el cambio se ve también ahí sin duplicar
  // el dato ni crear una segunda fuente de verdad.
  const handleGridEditItemField = (itemId, field, value) => {
    const item = itemsById[itemId];
    if (!item) return;
    onEditItem(itemId, { ...item, [field]: value });
  };

  const handleGridDeleteRequest = (movId) => {
    const found = movimientos.find((m) => m.id === movId);
    if (found) setDeleteTarget(found);
  };

  const handleOpenEvidencias = (mov) => setPhotoViewer({ id: mov.id, count: mov.fotoCount || 0 });

  const handleColumnFiltersChange = (key, selected) => setColumnFilters((prev) => ({ ...prev, [key]: selected }));
  const handleSortChange = (key, dir) => { setSortKey(key); setSortDir(dir); };

  // El bote de pintura antes era puramente local (useState por pestaña,
  // se perdía al recargar y no lo veían otros dispositivos) — ahora el
  // color vive en movimientos.paintColor (ver /api/movimientos/paint) y
  // llega sincronizado por el mismo canal de Realtime que el resto del
  // movimiento, así que acá solo se deriva del dato ya sincronizado.
  const paintedColors = useMemo(() => {
    const map = {};
    for (const m of movimientos) {
      if (m.tipo === tipo && m.paintColor) map[m.id] = m.paintColor;
    }
    return map;
  }, [movimientos, tipo]);
  const handlePaint = (colorKey) => {
    if (!selectedIds.length) return;
    onPaintMovimientos?.(selectedIds, colorKey);
  };
  const clearPaint = () => {
    const paintedIds = Object.keys(paintedColors);
    if (!paintedIds.length) return;
    onPaintMovimientos?.(paintedIds, null);
  };

  const ubicaciones = useMemo(() => {
    const list = new Set(items.map((it) => it.ubicacion).filter(Boolean));
    return ['Todos', ...Array.from(list).sort()];
  }, [items]);

  const operadores = useMemo(() => {
    const list = new Set(movimientos.filter((m) => m.tipo === tipo).map((m) => m.usuario).filter(Boolean));
    return ['Todos', ...Array.from(list).sort()];
  }, [movimientos, tipo]);

  const uniqueValuesForCol = useMemo(() => {
    const keys = allColumns.map(c => c.key);
    const map = {};
    for (const key of keys) {
      const set = new Set();
      const relevantMovs = movimientos.filter((m) => m.tipo === tipo);
      for (const m of relevantMovs) {
        let cellVal = '';
        const it = itemsById[m.itemId];
        const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
        
        if (key === 'id') cellVal = String(m.id);
        else if (key === 'itemId') cellVal = String(displayNoatumCode(it));
        else if (key === 'descripcion') cellVal = String(it?.descripcion || '');
        else if (key === 'proveedor') cellVal = String(it?.proveedor || '');
        else if (key === 'tag') cellVal = String(it?.tag || '');
        else if (key === 'itemCode') cellVal = String(it?.itemCode || '');
        else if (key === 'unidad') cellVal = String(it?.unidad || '');
        else if (key === 'ubicacion') cellVal = String(it?.ubicacion || '');
        else if (key === 'tipoResguardo') cellVal = String(it?.tipoResguardo || '');
        else if (key === 'frecuencia') cellVal = String(it?.frecuencia || '');
        else if (key === 'fechaHora') cellVal = `${m.fecha} ${m.hora}`;
        else if (key === 'stockAnterior') cellVal = String(trans.stockAnterior);
        else if (key === 'stockResultante') cellVal = String(trans.stockResultante);
        else cellVal = String(m[key] || '');
        
        set.add(cellVal);
      }
      map[key] = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return map;
  }, [movimientos, tipo, itemsById, stockTransitions]);

  const filtrados = useMemo(() => {
    const q = query.trim();
    return movimientos
      .filter((m) => m.tipo === tipo)
      .filter((m) => {
        if (filterUbicacion !== 'Todos') {
          const it = itemsById[m.itemId];
          if (it?.ubicacion !== filterUbicacion) return false;
        }
        if (filterUsuario !== 'Todos' && m.usuario !== filterUsuario) return false;
        if (filterColor !== 'Todos') {
          if (filterColor === 'Sin color') { if (m.paintColor) return false; }
          else if (m.paintColor !== filterColor) return false;
        }

        // Apply column-specific checklist filters
        for (const [key, selectedList] of Object.entries(columnFilters)) {
          if (!selectedList || selectedList.length === 0) continue;
          let cellVal = '';
          const it = itemsById[m.itemId];
          const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
          
          if (key === 'id') cellVal = String(m.id);
          else if (key === 'itemId') cellVal = String(displayNoatumCode(it));
          else if (key === 'descripcion') cellVal = String(it?.descripcion || '');
          else if (key === 'proveedor') cellVal = String(it?.proveedor || '');
          else if (key === 'tag') cellVal = String(it?.tag || '');
          else if (key === 'itemCode') cellVal = String(it?.itemCode || '');
          else if (key === 'unidad') cellVal = String(it?.unidad || '');
          else if (key === 'ubicacion') cellVal = String(it?.ubicacion || '');
          else if (key === 'tipoResguardo') cellVal = String(it?.tipoResguardo || '');
          else if (key === 'frecuencia') cellVal = String(it?.frecuencia || '');
          else if (key === 'fechaHora') cellVal = `${m.fecha} ${m.hora}`;
          else if (key === 'stockAnterior') cellVal = String(trans.stockAnterior);
          else if (key === 'stockResultante') cellVal = String(trans.stockResultante);
          else cellVal = String(m[key] || '');

          if (!selectedList.includes(cellVal)) return false;
        }

        if (!q) return true;
        const it = itemsById[m.itemId];
        // fuzzyIncludes ignora tildes, mayúsculas, guiones y espacios —
        // "ntm000123" o "ntm 000123" encuentran "NTM-000123" igual.
        return fuzzyIncludes(it?.descripcion, q) ||
               fuzzyIncludes(m.guia, q) ||
               fuzzyIncludes(m.fmr, q) ||
               fuzzyIncludes(m.pickingTicket, q) ||
               fuzzyIncludes(it?.proveedor, q) ||
               fuzzyIncludes(it?.itemCode, q) ||
               fuzzyIncludes(displayNoatumCode(it), q);
      });
  }, [movimientos, tipo, query, filterUbicacion, filterUsuario, filterColor, itemsById, columnFilters, stockTransitions]);

  // Ordenación interactiva de movimientos
  const ordenados = useMemo(() => {
    let list = [...filtrados];
    if (!sortKey) return list;
    const dir = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const itA = itemsById[a.itemId];
      const itB = itemsById[b.itemId];
      const transA = stockTransitions[a.id] || { stockAnterior: 0, stockResultante: 0 };
      const transB = stockTransitions[b.id] || { stockAnterior: 0, stockResultante: 0 };

      if (sortKey === 'id') {
        return a.id.localeCompare(b.id) * dir;
      }
      if (sortKey === 'itemId') {
        const codeA = displayNoatumCode(itA) || '';
        const codeB = displayNoatumCode(itB) || '';
        return codeA.localeCompare(codeB, undefined, { numeric: true }) * dir;
      }
      if (sortKey === 'descripcion') {
        return (itA?.descripcion || '').localeCompare(itB?.descripcion || '') * dir;
      }
      if (sortKey === 'proveedor') {
        return (itA?.proveedor || '').localeCompare(itB?.proveedor || '') * dir;
      }
      if (sortKey === 'tag') {
        return (itA?.tag || '').localeCompare(itB?.tag || '') * dir;
      }
      if (sortKey === 'itemCode') {
        return (itA?.itemCode || '').localeCompare(itB?.itemCode || '') * dir;
      }
      if (sortKey === 'unidad') {
        return (itA?.unidad || '').localeCompare(itB?.unidad || '') * dir;
      }
      if (sortKey === 'ubicacion') {
        return (itA?.ubicacion || '').localeCompare(itB?.ubicacion || '') * dir;
      }
      if (sortKey === 'tipoResguardo') {
        return (itA?.tipoResguardo || '').localeCompare(itB?.tipoResguardo || '') * dir;
      }
      if (sortKey === 'frecuencia') {
        return (itA?.frecuencia || '').localeCompare(itB?.frecuencia || '') * dir;
      }
      if (sortKey === 'fechaHora') {
        const fullA = `${a.fecha} ${a.hora}`;
        const fullB = `${b.fecha} ${b.hora}`;
        return fullA.localeCompare(fullB) * dir;
      }
      if (sortKey === 'usuario') {
        return (a.usuario || '').localeCompare(b.usuario || '') * dir;
      }
      if (sortKey === 'cantidad') {
        return (a.cantidad - b.cantidad) * dir;
      }
      if (sortKey === 'stockAnterior') {
        return (transA.stockAnterior - transB.stockAnterior) * dir;
      }
      if (sortKey === 'stockResultante') {
        return (transA.stockResultante - transB.stockResultante) * dir;
      }
      if (sortKey === 'guia') {
        return (a.guia || '').localeCompare(b.guia || '') * dir;
      }
      if (sortKey === 'ordenCompra') {
        return (a.ordenCompra || '').localeCompare(b.ordenCompra || '') * dir;
      }
      if (sortKey === 'fmr') {
        return (a.fmr || '').localeCompare(b.fmr || '') * dir;
      }
      if (sortKey === 'pickingTicket') {
        return (a.pickingTicket || '').localeCompare(b.pickingTicket || '') * dir;
      }
      if (sortKey === 'detalle') {
        return (a.detalle || '').localeCompare(b.detalle || '') * dir;
      }
      return 0;
    });
    return list;
  }, [filtrados, sortKey, sortDir, itemsById, stockTransitions]);

  const selectedAllVisible = ordenados.length > 0 && ordenados.every((m) => selectedIds.includes(m.id));
  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => selectedAllVisible
      ? prev.filter((id) => !ordenados.some((m) => m.id === id))
      : Array.from(new Set([...prev, ...ordenados.map((m) => m.id)])));
  };

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [query, filterUbicacion, filterUsuario, filterColor]);

  const totalPages = Math.ceil(filtrados.length / pageSize) || 1;

  const paginados = useMemo(() => {
    return ordenados.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  }, [ordenados, currentPage]);

  // Si hay filas seleccionadas, exporta solo esas — igual que en
  // Materiales/Stock (ver ItemsView.jsx). useCallback (no una función
  // suelta) porque se registra como acción rápida más abajo: sin
  // memoizar, el efecto que la registra se dispararía en cada render.
  const handleExport = useCallback(() => {
    const activeCols = allColumns.filter(c => visibleColumns.includes(c.key));
    const headers = activeCols.map(c => c.label);
    const base = selectedIds.length ? ordenados.filter((m) => selectedIds.includes(m.id)) : ordenados;
    const data = base.map(m => {
      const it = itemsById[m.itemId];
      const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
      return activeCols.map(c => {
        if (c.key === 'itemId') return displayNoatumCode(it);
        if (c.key === 'descripcion') return it?.descripcion || '';
        if (c.key === 'proveedor') return it?.proveedor || '';
        if (c.key === 'tag') return it?.tag || '';
        if (c.key === 'itemCode') return it?.itemCode || '';
        if (c.key === 'unidad') return it?.unidad || '';
        if (c.key === 'ubicacion') return it?.ubicacion || '';
        if (c.key === 'tipoResguardo') return it?.tipoResguardo || '';
        if (c.key === 'frecuencia') return it?.frecuencia || '';
        if (c.key === 'stockAnterior') return trans.stockAnterior;
        if (c.key === 'stockResultante') return trans.stockResultante;
        if (c.key === 'fechaHora') return `${m.fecha} ${m.hora}`;
        if (c.key === 'evidencia') return m.fotoCount > 0 ? `${m.fotoCount} fotos` : '—';
        return m[c.key] || '';
      });
    });
    exportToExcel(data, `noatum_${tipo.toLowerCase()}_export.xls`, headers);
  }, [allColumns, visibleColumns, selectedIds, ordenados, itemsById, stockTransitions, tipo, exportToExcel]);

  // "Importar Excel" en Recepciones: se parsea del lado del cliente (ver
  // lib/excel/recepcionesExcel.js) y las líneas resultantes solo
  // pre-cargan NuevaRecepcionModal — el usuario revisa/completa ahí antes
  // de guardar, mismo camino que "Recepción múltiple" manual.
  const recepcionImportInputRef = useRef(null);
  const [importingRecepcion, setImportingRecepcion] = useState(false);
  const handleImportRecepcionFile = useCallback(async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportingRecepcion(true);
    try {
      const { header, lineas } = await parseRecepcionLineasXlsx(file);
      if (!lineas.length) {
        showToast?.('El archivo no tiene filas con datos.', 'warning');
        return;
      }
      onImportRecepcionExcel?.({ header, lineas });
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setImportingRecepcion(false);
    }
  }, [onImportRecepcionExcel, showToast]);

  // Reemplaza al FAB flotante: todas las formas de crear/exportar un
  // registro de esta sección se registran acá y aparecen como un menú en
  // abanico al mantener presionado el ícono de esta sección en la barra
  // de navegación de abajo — mismo gesto que los accesos directos del
  // Home de iPhone, con el look del "+" de Google Drive (varias opciones
  // apiladas, no un solo botón).
  useEffect(() => {
    const actions = [
      { label: tipo === 'Entrada' ? 'Registrar recepción' : 'Registrar despacho', icon: tipo === 'Entrada' ? PackagePlus : PackageMinus, tone: tipo === 'Entrada' ? 'success' : 'danger', onClick: onOpenForm },
    ];
    if (tipo === 'Entrada' && onOpenNuevaRecepcion) {
      actions.push({ label: 'Recepción múltiple', icon: Layers, tone: 'primary', onClick: onOpenNuevaRecepcion });
    }
    if (tipo === 'Entrada' && onOpenRecepcionAssistant) {
      actions.push({ label: 'Asistente IA de Recepción', icon: Bot, tone: 'primary', onClick: onOpenRecepcionAssistant });
    }
    if (tipo === 'Entrada' && onImportRecepcionExcel) {
      actions.push({ label: 'Importar Excel', icon: Upload, tone: 'primary', onClick: () => recepcionImportInputRef.current?.click() });
    }
    // Exclusivo de Soporte: carga historial real por lote (varias guías en
    // una sola planilla, sin revisión manual una por una — ver
    // ImportarRecepcionesLoteModal.jsx). El resto de los roles ni ve esta
    // opción; el servidor igual la protegería si alguien insistiera
    // (misma revalidación de rol que ya usa la fecha, ver /api/recepciones).
    if (tipo === 'Entrada' && onOpenImportarRecepcionesLote && user?.role === ROLES.SOPORTE) {
      actions.push({ label: 'Importar en lote (Soporte)', icon: Layers, tone: 'primary', onClick: onOpenImportarRecepcionesLote });
    }
    if (tipo === 'Salida' && onOpenImportarDespachos) {
      actions.push({ label: 'Importar Excel', icon: Upload, tone: 'primary', onClick: onOpenImportarDespachos });
    }
    actions.push({ label: 'Exportar a Excel', icon: ArrowDownToLine, tone: 'primary', onClick: handleExport });
    setQuickAction({ key: tipo === 'Entrada' ? 'recepciones' : 'despachos', actions });
    return () => setQuickAction(null);
  }, [tipo, onOpenForm, onOpenNuevaRecepcion, onOpenRecepcionAssistant, onImportRecepcionExcel, onOpenImportarRecepcionesLote, onOpenImportarDespachos, handleExport, setQuickAction, user?.role]);

  const thresholdRule = (validaciones || []).find(r => r.id === 'stock_minimo_alerta');
  const threshold = thresholdRule ? Number(thresholdRule.valor) : 5;

  return (
    <div className="space-y-4 font-sans animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div data-tour="movimiento-toolbar" className="flex flex-wrap items-center gap-2 w-full sm:w-auto flex-1">
          <SearchInput
            value={searchDraft}
            onChange={handleSearchChange}
            onClear={() => setSearchDraft('')}
            placeholder="Buscar por ítem, guía o FMR…"
            className="w-full sm:max-w-xs"
          />
          
          {/* De acá para abajo, todo oculto en mobile (hidden md:*): son
              las mismas acciones que ahora viven en el menú de mantener
              presionado el ícono de esta sección en la barra de
              navegación — mostrarlas también acá las duplicaba y le
              quitaba a la lista buena parte de la pantalla. En escritorio
              siguen siendo el único camino (no hay barra de navegación
              inferior ahí), así que se mantienen. */}
          <div className="hidden md:block">
            <ColumnSelector columns={allColumns} visibleColumns={visibleColumns} onChange={setVisibleColumns} />
          </div>

          {/* Button ya trae "inline-flex" fijo en su propia className, sin
              condicionarlo — pasarle "hidden" por afuera no alcanza a
              ganarle a eso (misma especificidad CSS, y en el HTML final
              "inline-flex" queda escrito después). Por eso, acá y en el
              resto de los botones de este bloque, el "hidden md:*" va en
              un <div> que lo envuelve, no en el className del Button. */}
          <div className="hidden md:block">
            <Button variant="secondary" size="md" icon={Pencil} onClick={onOpenHeadersConfig} className="border-slate-250 dark:border-slate-750 text-slate-750 dark:text-slate-200">
              Encabezados
            </Button>
          </div>

          {tipo === 'Entrada' && onImportRecepcionExcel && (
            <>
              <div className="hidden md:block">
                <Button variant="secondary" size="md" icon={Upload} loading={importingRecepcion} onClick={() => recepcionImportInputRef.current?.click()} className="border-slate-250 dark:border-slate-750 text-slate-750 dark:text-slate-200">
                  Importar Excel
                </Button>
              </div>
              <input ref={recepcionImportInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImportRecepcionFile} />
            </>
          )}

          {tipo === 'Salida' && onOpenImportarDespachos && (
            <div className="hidden md:block">
              <Button variant="secondary" size="md" icon={Upload} onClick={onOpenImportarDespachos} className="border-slate-250 dark:border-slate-750 text-slate-750 dark:text-slate-200">
                Importar Excel
              </Button>
            </div>
          )}

          <div className="hidden md:block">
            <Button variant="secondary" size="md" icon={ArrowDownToLine} onClick={handleExport} className="border-slate-250 dark:border-slate-750 text-slate-750 dark:text-slate-200">
              Exportar a Excel
            </Button>
          </div>
        </div>
        {tipo === 'Entrada' && onOpenRecepcionAssistant && (
          <button
            type="button"
            onClick={onOpenRecepcionAssistant}
            className="hidden md:flex min-h-[44px] items-center gap-2 rounded-md border-2 border-blue-200 bg-blue-50 px-4 py-2 text-left shadow-sm transition-colors hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/30 dark:hover:bg-blue-900/40"
          >
            <Bot size={18} strokeWidth={2.5} className="shrink-0 text-blue-600 dark:text-blue-300" />
            <span className="flex flex-col leading-tight">
              <span className="text-sm font-extrabold text-blue-700 dark:text-blue-200">Asistente IA de Recepción</span>
              <span className="hidden sm:inline text-[10px] font-semibold text-blue-600/80 dark:text-blue-300/80">Escanea guías, detecta materiales y prepara una recepción editable.</span>
            </span>
          </button>
        )}
        {tipo === 'Entrada' && onOpenNuevaRecepcion && (
          <div className="hidden md:block">
            <Button icon={Layers} variant="secondary" onClick={onOpenNuevaRecepcion}>
              Recepción múltiple
            </Button>
          </div>
        )}
        <div className="hidden md:block">
          <Button icon={tipo === 'Entrada' ? PackagePlus : PackageMinus} variant={tipo === 'Entrada' ? 'primary' : 'danger'} onClick={onOpenForm}>
            {tipo === 'Entrada' ? 'Registrar recepción' : 'Registrar despacho'}
          </Button>
        </div>
      </div>


      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3 bg-slate-50 dark:bg-slate-900/40 p-3 rounded-2xl border border-slate-150 dark:border-slate-800/80 select-none w-full">
        {/* Filtro Ubicación con Icono. En mobile los dos filtros van en
            grid de 2 columnas (antes cada uno ocupaba su propia fila
            completa) — con poco contenido en la lista, esa altura extra
            empujaba la primera tarjeta justo a la zona donde flotan el FAB
            y el asistente de IA. */}
        <div className="relative sm:min-w-[180px]">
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

        {/* Filtro Operador con Icono */}
        <div className="relative sm:min-w-[180px]">
          <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-500 dark:text-blue-400 shrink-0" strokeWidth={2.2} />
          <select 
            value={filterUsuario} 
            onChange={(e) => setFilterUsuario(e.target.value)}
            className="pl-9 pr-8 w-full min-h-[34px] rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-705 dark:text-slate-200 outline-none cursor-pointer focus:ring-1 focus:ring-blue-500/50 appearance-none"
          >
            {operadores.map((o) => <option key={o} value={o} className="dark:bg-slate-950">{o === 'Todos' ? 'Todos los operadores' : o}</option>)}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
            <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
          </div>
        </div>

        {/* Filtrar por color del bote de pintura — mismo criterio que
            Materiales/Stock (ItemsView.jsx). */}
        <div className="relative sm:min-w-[170px]">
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

        <span className="ml-auto text-xs font-bold text-slate-400 dark:text-slate-500 font-mono">{filtrados.length} de {movimientos.filter((m) => m.tipo === tipo).length} registros</span>
      </div>

      {filtrados.length === 0 ? (
        <EmptyState icon={EmptyIcon} title={`Sin ${tipo === 'Entrada' ? 'recepciones' : 'despachos'} todavía`} subtitle="Se van a listar aquí apenas registres el primero." />
      ) : (
        <>
          {/* Vista Escritorio / Tablet: grilla tipo Excel — mismo patrón que
              Materiales/Stock (ver ItemsView.jsx/ItemsGrid.jsx): edición de
              celda, rango, copiar/pegar, filtro nativo en el encabezado,
              alinear/tamaño de letra y bote de pintura. */}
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
                {selectedIds.length > 0 ? `${selectedIds.length} seleccionado(s)` : 'Clic en el ícono del encabezado para filtrar/ordenar'}
              </span>
            </div>
            <MovimientosGrid
              rows={ordenados}
              columns={gridColumns}
              itemsById={itemsById}
              stockTransitions={stockTransitions}
              tipo={tipo}
              threshold={threshold}
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
              onEditField={handleGridEditField}
              onEditItemField={handleGridEditItemField}
              onOpenEvidencias={handleOpenEvidencias}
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
            />
          </div>

          {/* Vista Móvil. pb-28: margen de seguridad para que el último
              ítem no quede tapado por el FAB ni el asistente de IA al
              scrollear hasta el fondo. */}
          <div className="block md:hidden space-y-3 pb-28">
            {paginados.map((m) => {
              const it = itemsById[m.itemId];
              const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
              return (
                <SwipeableRow
                  key={m.id}
                  className="rounded-2xl"
                  actions={[
                    { label: 'Eliminar', icon: Trash2, tone: 'danger', onClick: () => setDeleteTarget(m) },
                  ]}
                >
                <Card hoverable padding="p-4" className="text-slate-800 dark:text-slate-100">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-mono font-bold text-slate-400 dark:text-slate-550">{m.id}</p>
                      <p className="mt-0.5 text-sm font-bold text-slate-800 dark:text-slate-200 leading-snug">{it?.descripcion || '—'}</p>
                      <p className="text-[10px] font-mono text-slate-450 dark:text-slate-550 mt-0.5">{displayNoatumCode(it)}</p>
                    </div>
                    <div className="text-right">
                      <span className={`font-mono text-sm font-extrabold shrink-0 ${tipo === 'Entrada' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                        {tipo === 'Entrada' ? '' : '−'}{m.cantidad}
                      </span>
                      <p className="text-[9px] text-slate-450 dark:text-slate-550 font-mono font-semibold mt-0.5">Saldo: {trans.stockResultante}</p>
                    </div>
                  </div>
                  
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-800/80 pt-3 text-[11px] text-slate-500">
                    <div>
                      <p className="text-slate-400 dark:text-slate-550 font-medium font-sans">Operador</p>
                      <p className="text-slate-750 dark:text-slate-300 truncate font-semibold">{m.usuario}</p>
                    </div>
                    <div>
                      <p className="text-slate-400 dark:text-slate-550 font-medium font-sans">Fecha / Hora</p>
                      <p className="font-mono text-slate-650 dark:text-slate-400">{formatDisplay(m.fecha)} {m.hora}</p>
                    </div>
                  </div>
                  
                  <div className="mt-3 border-t border-slate-100 dark:border-slate-800/80 pt-3 text-[11px] text-slate-500">
                    <p className="text-slate-400 dark:text-slate-550 font-medium">{tipo === 'Entrada' ? 'Guía / OC' : 'FMR / Picking'}</p>
                    <p className="text-slate-700 dark:text-slate-300 font-semibold mt-0.5 truncate">
                      {tipo === 'Entrada'
                        ? `Guía: ${m.guia || '—'} · OC: ${m.ordenCompra || '—'}`
                        : `FMR: ${m.fmr || '—'} · Ticket: ${m.pickingTicket || '—'}`
                      }
                    </p>
                    {m.detalle && <p className="mt-2 text-slate-600 dark:text-slate-400 italic bg-slate-50 dark:bg-slate-950/40 p-2 rounded-xl border border-slate-150 dark:border-slate-850/80 leading-relaxed">{m.detalle}</p>}
                  </div>
                  
                  <div className="mt-3 border-t border-slate-100 dark:border-slate-800/80 pt-2.5 flex items-center justify-between">
                    <button 
                      onClick={() => setPhotoViewer({ id: m.id, count: m.fotoCount || 0 })}
                      className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold rounded-full px-2.5 py-1 border cursor-pointer transition-colors ${
                        (m.fotoCount || 0) > 0 
                          ? 'text-amber-600 bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/25'
                          : 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <Camera size={11} />
                      <span>Evidencias {(m.fotoCount || 0) > 0 ? `(${(m.fotoCount)})` : ''}</span>
                    </button>
                    <button
                      onClick={() => setDeleteTarget(m)}
                      className="flex items-center gap-1 text-[10px] font-bold text-rose-600 bg-rose-500/10 hover:bg-rose-500/20 px-2.5 py-1 rounded-xl transition-colors cursor-pointer border border-rose-500/25"
                    >
                      <Trash2 size={11} /> Eliminar
                    </button>
                  </div>
                </Card>
                </SwipeableRow>
              );
            })}
          </div>

          {/* Controles de Paginación — solo la vista móvil de tarjetas; la
              grilla de escritorio muestra todo lo filtrado con scroll
              virtualizado, sin paginar (ver ItemsView.jsx, mismo criterio). */}
          {totalPages > 1 && (
            <div className="flex md:hidden items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-4 mt-4 select-none">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Página <strong>{currentPage}</strong> de <strong>{totalPages}</strong> ({filtrados.length} movimientos)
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

      {photoViewer && (
        <Modal 
          open={!!photoViewer} 
          onClose={() => {
            setPhotoViewer(null);
            refreshData?.();
          }} 
          title="Evidencias Fotográficas" 
          subtitle={`Movimiento: ${photoViewer.id}`}
        >
          <div className="space-y-4 font-sans">
            <EvidenceManager
              tipo="movimiento"
              recordId={photoViewer.id}
              user={user}
              showToast={showToast}
              onUpdate={() => {
                refreshData?.();
              }}
            />
            <div className="flex justify-end pt-2 border-t border-slate-105 dark:border-slate-800">
              <Button onClick={() => {
                setPhotoViewer(null);
                refreshData?.();
              }}>Cerrar</Button>
            </div>
          </div>
        </Modal>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        tone="danger"
        title="Eliminar movimiento"
        description="Se actualizará el saldo de stock correspondiente. Esta acción no se puede deshacer."
        confirmLabel="Eliminar movimiento"
        loadingLabel="Eliminando…"
        loading={deleting}
        onConfirm={confirmDeleteMovimiento}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default React.memo(MovimientoTipoView);
