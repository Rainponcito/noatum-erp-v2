import React, { useCallback, useMemo, useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { GridCellKind, CompactSelection } from '@glideapps/glide-data-grid';
import '@glideapps/glide-data-grid/dist/index.css';
import { formatDisplay, displayNoatumCode } from '@/lib/helpers';
import { PAINT_PALETTE } from '@/lib/constants';
import GridFilterPopover from '@/components/ui/GridFilterPopover';

const PAINT_MAP = Object.fromEntries(PAINT_PALETTE.map((c) => [c.key, c]));

// Misma base que ItemsGrid.jsx (Materiales) — ver ese archivo para el
// razonamiento de cada pieza (ssr:false, tema, filtro nativo por
// encabezado, bote de pintura). Acá la fila es un movimiento (Recepción o
// Despacho): EDITABLE_FIELDS son los propios del movimiento (cantidad,
// guía, OC, FMR, picking, detalle) y se guardan vía onEditField;
// ITEM_EDITABLE_FIELDS son de la ficha maestra del material relacionado
// (descripción, proveedor, TAG, item code, unidad, ubicación) — editar
// esas celdas acá escribe directo en `items` vía onEditItemField, el
// mismo camino que usa Materiales/Stock, para que cualquier cambio se
// vea también ahí sin duplicar el dato.
const DataEditor = dynamic(() => import('@glideapps/glide-data-grid').then((m) => m.DataEditor), { ssr: false });

const EDITABLE_FIELDS = new Set(['cantidad', 'guia', 'ordenCompra', 'fmr', 'pickingTicket', 'detalle']);
const ITEM_EDITABLE_FIELDS = new Set(['descripcion', 'proveedor', 'tag', 'itemCode', 'unidad', 'ubicacion']);

const LIGHT_THEME = {
  accentColor: '#2563eb', accentFg: '#ffffff', accentLight: 'rgba(37,99,235,0.1)',
  textDark: '#0f172a', textMedium: '#475569', textLight: '#94a3b8', textBubble: '#0f172a',
  bgIconHeader: '#64748b', fgIconHeader: '#ffffff', textHeader: '#334155', textHeaderSelected: '#ffffff',
  bgCell: '#ffffff', bgCellMedium: '#f8fafc', bgHeader: '#f1f5f9', bgHeaderHasFocus: '#e2e8f0', bgHeaderHovered: '#e2e8f0',
  bgBubble: '#f1f5f9', bgBubbleSelected: '#ffffff', bgSearchResult: '#fef9c3',
  borderColor: 'rgba(15,23,42,0.08)', drilldownBorder: 'rgba(15,23,42,0.2)', linkColor: '#2563eb',
  headerFontStyle: '700 12px', baseFontStyle: '12px', fontFamily: 'inherit',
};
const DARK_THEME = {
  ...LIGHT_THEME, accentColor: '#3b82f6', accentLight: 'rgba(59,130,246,0.16)',
  textDark: '#e2e8f0', textMedium: '#94a3b8', textLight: '#64748b', textBubble: '#e2e8f0',
  bgIconHeader: '#94a3b8', textHeader: '#cbd5e1', bgCell: '#0f172a', bgCellMedium: '#131c2e',
  bgHeader: '#1e293b', bgHeaderHasFocus: '#263548', bgHeaderHovered: '#263548',
  bgBubble: '#1e293b', bgBubbleSelected: '#0f172a', bgSearchResult: '#422006',
  borderColor: 'rgba(226,232,240,0.08)', drilldownBorder: 'rgba(226,232,240,0.25)', linkColor: '#60a5fa',
};

const FONT_SIZE_PX = { sm: '11px', md: '12px', lg: '14px' };

function useNoatumTheme() {
  const [isDark, setIsDark] = useState(true);
  useEffect(() => {
    const read = () => setIsDark((localStorage.getItem('noatum_theme') || 'dark') !== 'light');
    read();
    window.addEventListener('noatum_theme_changed', read);
    return () => window.removeEventListener('noatum_theme_changed', read);
  }, []);
  return isDark;
}

export default function MovimientosGrid({
  rows,
  columns: colDefs,
  itemsById,
  stockTransitions,
  tipo,
  threshold,
  selectedIds,
  onSelectionChange,
  onEditField,
  onEditItemField,
  onOpenEvidencias,
  onDeleteRequest,
  onColumnResize,
  onColumnMoved,
  rowHeight = 34,
  align = 'center',
  fontSize = 'md',
  headerAlign = 'left',
  paintedColors,
  uniqueValuesForCol = {},
  columnFilters = {},
  onColumnFiltersChange,
  sortKey,
  sortDir,
  onSortChange,
}) {
  const isDark = useNoatumTheme();
  const theme = isDark ? DARK_THEME : LIGHT_THEME;
  const baseFontStyle = FONT_SIZE_PX[fontSize] || FONT_SIZE_PX.md;
  const contentAlign = align === 'left' || align === 'right' ? align : 'center';

  const columns = useMemo(() => colDefs.map((c) => ({ title: c.label, id: c.key, width: c.width || 140, hasMenu: false })), [colDefs]);

  const idToRowIndex = useMemo(() => {
    const map = new Map();
    rows.forEach((m, idx) => map.set(m.id, idx));
    return map;
  }, [rows]);

  const gridSelection = useMemo(() => {
    let sel = CompactSelection.empty();
    for (const id of selectedIds || []) {
      const idx = idToRowIndex.get(id);
      if (idx !== undefined) sel = sel.add(idx);
    }
    return { rows: sel, columns: CompactSelection.empty() };
  }, [selectedIds, idToRowIndex]);

  const getCellContent = useCallback(([col, row]) => {
    const m = rows[row];
    if (!m) return { kind: GridCellKind.Loading, allowOverlay: false };
    const key = colDefs[col]?.key;
    const it = itemsById[m.itemId];
    const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
    const paintKey = paintedColors?.[m.id];
    const paintColor = paintKey && PAINT_MAP[paintKey];
    const paintOverride = paintColor ? { bgCell: isDark ? paintColor.canvasDark : paintColor.canvasLight } : null;

    if (key === 'id') {
      return { kind: GridCellKind.Text, data: m.id, displayData: m.id, allowOverlay: false, readonly: true, contentAlign, themeOverride: { baseFontStyle: `700 ${baseFontStyle}`, ...paintOverride } };
    }
    if (key === 'itemId') {
      return { kind: GridCellKind.Text, data: displayNoatumCode(it), displayData: displayNoatumCode(it), allowOverlay: false, readonly: true, contentAlign, themeOverride: { textDark: theme.linkColor, baseFontStyle: `700 ${baseFontStyle}`, ...paintOverride } };
    }
    if (key === 'fechaHora') {
      // Editable para poder corregir un movimiento mal cargado (fecha
      // equivocada) sin tener que borrarlo y recrearlo — solo la fecha
      // (DD-MM-AAAA al principio del texto) se toma en cuenta al guardar,
      // la hora queda como quedó registrada. Ver applyCellEdit más abajo
      // y MovimientoTipoView.handleGridEditField (valida el formato).
      const txt = `${formatDisplay(m.fecha)} ${m.hora || ''}`.trim();
      return { kind: GridCellKind.Text, data: txt, displayData: txt, allowOverlay: true, readonly: false, contentAlign: 'center', themeOverride: { baseFontStyle, ...paintOverride } };
    }
    if (key === 'stockAnterior') {
      return { kind: GridCellKind.Number, data: trans.stockAnterior, displayData: String(trans.stockAnterior), allowOverlay: false, readonly: true, contentAlign: 'center', themeOverride: { baseFontStyle, ...paintOverride } };
    }
    if (key === 'stockResultante') {
      const val = trans.stockResultante;
      const bg = val <= 0 ? 'rgba(244,63,94,0.14)' : val <= threshold ? 'rgba(245,158,11,0.14)' : 'rgba(16,185,129,0.12)';
      const fg = val <= 0 ? '#e11d48' : val <= threshold ? '#d97706' : '#059669';
      return { kind: GridCellKind.Number, data: val, displayData: String(val), allowOverlay: false, readonly: true, contentAlign: 'center', themeOverride: { bgCell: bg, textDark: fg, baseFontStyle: `700 ${baseFontStyle}` } };
    }
    if (key === 'evidencia') {
      const count = m.fotoCount || 0;
      const txt = count > 0 ? `${count} foto(s)` : 'Sin evidencias';
      return { kind: GridCellKind.Text, data: txt, displayData: txt, allowOverlay: false, readonly: true, contentAlign: 'center', themeOverride: { textDark: count > 0 ? '#d97706' : theme.textMedium, baseFontStyle: `700 ${baseFontStyle}`, ...paintOverride } };
    }
    if (key === 'cantidad') {
      const val = Number(m.cantidad || 0);
      return {
        kind: GridCellKind.Number, data: val, displayData: `${tipo === 'Entrada' ? '' : '−'}${val}`, allowOverlay: true, readonly: false, contentAlign: 'center',
        themeOverride: { textDark: tipo === 'Entrada' ? '#059669' : '#e11d48', baseFontStyle: `700 ${baseFontStyle}`, ...paintOverride },
      };
    }
    if (key === 'usuario') {
      return { kind: GridCellKind.Text, data: m.usuario || '', displayData: m.usuario || '—', allowOverlay: false, readonly: true, contentAlign, themeOverride: { baseFontStyle, ...paintOverride } };
    }

    // Campos de la ficha maestra del material — editables también acá
    // (a pedido: "editar todo como Excel" desde cualquier vista), pero se
    // guardan directo en `items` (onEditItemField), nunca en el
    // movimiento. tipoResguardo/frecuencia quedan de solo lectura porque
    // dependen uno del otro (validación propia de Preservación).
    if (ITEM_EDITABLE_FIELDS.has(key)) {
      const value = it?.[key] || '';
      // Descripción es texto libre, casi siempre más largo que la columna
      // — con el alineado centrado (el que trae por defecto el botón de
      // alinear) el texto se corta por ambos lados sin ningún aviso,
      // dejando ilegible justo el dato que identifica la fila. Se fuerza
      // a la izquierda siempre acá, sin importar el botón general.
      const isLongText = key === 'descripcion';
      return { kind: GridCellKind.Text, data: value, displayData: value || '—', allowOverlay: true, readonly: false, contentAlign: isLongText ? 'left' : contentAlign, themeOverride: { baseFontStyle, ...paintOverride } };
    }
    if (key === 'tipoResguardo' || key === 'frecuencia') {
      const value = it?.[key] || '';
      return { kind: GridCellKind.Text, data: value, displayData: value || '—', allowOverlay: false, readonly: true, contentAlign, themeOverride: { baseFontStyle, ...paintOverride } };
    }

    const editable = EDITABLE_FIELDS.has(key);
    const value = m[key] || '';
    const isLongText = key === 'detalle';
    return { kind: GridCellKind.Text, data: value, displayData: value || '—', allowOverlay: editable, readonly: !editable, contentAlign: isLongText ? 'left' : contentAlign, themeOverride: { baseFontStyle, ...paintOverride } };
  }, [rows, colDefs, itemsById, stockTransitions, threshold, theme, contentAlign, baseFontStyle, paintedColors, isDark, tipo]);

  const applyCellEdit = useCallback(([col, row], newValue) => {
    const key = colDefs[col]?.key;
    const m = rows[row];
    if (!m) return;
    if (key === 'fechaHora') {
      const raw = String(newValue.data ?? '').trim();
      if (raw === `${formatDisplay(m.fecha)} ${m.hora || ''}`.trim()) return;
      onEditField(m, 'fecha', raw);
      return;
    }
    const nextVal = key === 'cantidad' ? Number(newValue.data ?? 0) : (newValue.data ?? '');
    if (ITEM_EDITABLE_FIELDS.has(key)) {
      const it = itemsById[m.itemId];
      if (!it || (it[key] || '') === nextVal) return;
      onEditItemField(it.id, key, nextVal);
      return;
    }
    if (!EDITABLE_FIELDS.has(key)) return;
    if (m[key] === nextVal) return;
    // La cantidad inválida (0, negativa, texto) NO se descarta acá en
    // silencio — antes había un `return` extra justo acá que cortaba
    // ANTES de llegar a onEditField, así que la celda volvía sola a su
    // valor anterior sin ninguna explicación. El aviso de "la cantidad
    // debe ser un número positivo" ya existe en
    // MovimientoTipoView.handleGridEditField, pero nunca se ejecutaba
    // porque ese return madrugaba antes de llegar ahí.
    onEditField(m, key, nextVal);
  }, [rows, colDefs, itemsById, onEditField, onEditItemField]);

  const handleCellEdited = useCallback((cell, newValue) => applyCellEdit(cell, newValue), [applyCellEdit]);
  const handleCellsEdited = useCallback((items) => {
    for (const { location, value } of items) applyCellEdit(location, value);
    return true;
  }, [applyCellEdit]);

  const handleCellClicked = useCallback(([col, row]) => {
    const key = colDefs[col]?.key;
    if (key === 'evidencia') {
      const m = rows[row];
      if (m) onOpenEvidencias(m);
    }
  }, [rows, colDefs, onOpenEvidencias]);

  const [menu, setMenu] = useState(null);
  const handleCellContextMenu = useCallback(([, row], event) => {
    const m = rows[row];
    if (!m) return;
    event.preventDefault?.();
    setMenu({ x: event.bounds ? event.bounds.x + event.localEventX : event.clientX || 0, y: event.bounds ? event.bounds.y + event.localEventY : event.clientY || 0, movId: m.id });
  }, [rows]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => { window.removeEventListener('click', close); window.removeEventListener('scroll', close, true); };
  }, [menu]);

  const handleGridSelectionChange = useCallback((sel) => {
    const ids = [];
    sel.rows.toArray().forEach((idx) => { const m = rows[idx]; if (m) ids.push(m.id); });
    onSelectionChange(ids);
  }, [rows, onSelectionChange]);

  const handleColumnResize = useCallback((column, newSize) => onColumnResize?.(column.id, newSize), [onColumnResize]);
  const handleColumnMoved = useCallback((startIndex, endIndex) => onColumnMoved?.(startIndex, endIndex), [onColumnMoved]);

  const gridWrapperRef = useRef(null);
  const normalizeHeaderAnchor = useCallback((bounds) => {
    if (!bounds) return null;
    const wrapper = gridWrapperRef.current?.getBoundingClientRect?.();
    if (!wrapper) return bounds;
    const isLocal = bounds.y < wrapper.top - 8 || bounds.x < wrapper.left - 8;
    return isLocal
      ? { ...bounds, x: wrapper.left + bounds.x, y: wrapper.top + bounds.y }
      : bounds;
  }, []);
  const [openFilterCol, setOpenFilterCol] = useState(null);
  const handleHeaderMenuClick = useCallback((colIndex, screenPosition) => {
    const anchor = normalizeHeaderAnchor(screenPosition);
    if (anchor) setOpenFilterCol({ colIndex, anchor });
  }, [normalizeHeaderAnchor]);
  const handleHeaderClicked = useCallback((colIndex, event) => {
    event?.preventDefault?.();
    const anchor = normalizeHeaderAnchor(event?.bounds);
    if (anchor) setOpenFilterCol({ colIndex, anchor });
  }, [normalizeHeaderAnchor]);
  const openFilterKey = openFilterCol ? colDefs[openFilterCol.colIndex]?.key : null;

  // Mismo comportamiento que ItemsGrid: el ícono de filtro queda siempre
  // visible para indicar que el encabezado abre filtro/orden avanzado.
  const handleDrawHeader = useCallback((args, drawContent) => {
    const { ctx, rect, column, theme: t } = args;
    const fillStyle = t.textHeader;
    const active = Boolean(columnFilters?.[column.id]?.length) || sortKey === column.id;
    const badgeX = rect.x + rect.width - 28;
    const badgeY = rect.y + 8;
    const badgeW = 18;
    const badgeH = 18;
    const radius = 5;
    const textWidth = Math.max(24, badgeX - rect.x - 16);

    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.font = t.headerFontFull;

    let title = column.title;
    if (ctx.measureText(title).width > textWidth) {
      while (title.length > 3 && ctx.measureText(`${title}…`).width > textWidth) title = title.slice(0, -1);
      title = `${title.trimEnd()}…`;
    }

    ctx.textAlign = headerAlign === 'center' ? 'center' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      title,
      headerAlign === 'center' ? rect.x + textWidth / 2 + 8 : rect.x + 10,
      rect.y + rect.height / 2
    );

    ctx.beginPath();
    ctx.moveTo(badgeX + radius, badgeY);
    ctx.lineTo(badgeX + badgeW - radius, badgeY);
    ctx.quadraticCurveTo(badgeX + badgeW, badgeY, badgeX + badgeW, badgeY + radius);
    ctx.lineTo(badgeX + badgeW, badgeY + badgeH - radius);
    ctx.quadraticCurveTo(badgeX + badgeW, badgeY + badgeH, badgeX + badgeW - radius, badgeY + badgeH);
    ctx.lineTo(badgeX + radius, badgeY + badgeH);
    ctx.quadraticCurveTo(badgeX, badgeY + badgeH, badgeX, badgeY + badgeH - radius);
    ctx.lineTo(badgeX, badgeY + radius);
    ctx.quadraticCurveTo(badgeX, badgeY, badgeX + radius, badgeY);
    ctx.closePath();
    ctx.globalAlpha = 1;
    ctx.fillStyle = active ? '#2563eb' : 'rgba(100,116,139,0.12)';
    ctx.fill();
    ctx.strokeStyle = active ? '#1d4ed8' : 'rgba(100,116,139,0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const iconX = badgeX + badgeW / 2;
    const iconY = badgeY + badgeH / 2 + 1;
    ctx.beginPath();
    ctx.moveTo(iconX - 5, iconY - 6);
    ctx.lineTo(iconX + 5, iconY - 6);
    ctx.lineTo(iconX + 1.8, iconY - 1.5);
    ctx.lineTo(iconX + 1.8, iconY + 4.5);
    ctx.lineTo(iconX - 1.8, iconY + 3);
    ctx.lineTo(iconX - 1.8, iconY - 1.5);
    ctx.closePath();
    ctx.fillStyle = active ? '#ffffff' : '#64748b';
    ctx.fill();
    ctx.restore();
  }, [headerAlign, columnFilters, sortKey]);

  const editorRef = useRef(null);
  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.updateCells(colDefs.map((_, i) => ({ cell: [i, -1] })));
  }, [headerAlign, colDefs, columnFilters, sortKey]);

  return (
    <div ref={gridWrapperRef} className="relative erp-table-shell rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800" style={{ height: 600 }}>
      <DataEditor
        ref={editorRef}
        columns={columns}
        rows={rows.length}
        getCellContent={getCellContent}
        onCellEdited={handleCellEdited}
        onCellsEdited={handleCellsEdited}
        onCellClicked={handleCellClicked}
        onCellContextMenu={handleCellContextMenu}
        onHeaderMenuClick={handleHeaderMenuClick}
        onHeaderClicked={handleHeaderClicked}
        drawHeader={handleDrawHeader}
        rowMarkers={{ kind: 'both', checkboxStyle: 'square', width: 38 }}
        rowSelectionMode="multi"
        rowSelect="multi"
        gridSelection={gridSelection}
        onGridSelectionChange={handleGridSelectionChange}
        onColumnResize={handleColumnResize}
        onColumnMoved={handleColumnMoved}
        freezeColumns={1}
        rowHeight={rowHeight}
        headerHeight={36}
        smoothScrollX
        smoothScrollY
        theme={theme}
        width="100%"
        height="100%"
        getCellsForSelection
        onPaste
        keybindings={{ search: true, copy: true, paste: true }}
      />

      {openFilterKey && (
        <GridFilterPopover
          anchor={openFilterCol.anchor}
          label={colDefs[openFilterCol.colIndex]?.label || ''}
          uniqueValues={uniqueValuesForCol[openFilterKey] || []}
          selectedValues={columnFilters[openFilterKey] || []}
          onChange={(selected) => onColumnFiltersChange?.(openFilterKey, selected)}
          onSort={onSortChange ? (dir) => onSortChange(openFilterKey, dir) : undefined}
          sortDir={sortKey === openFilterKey ? sortDir : null}
          onClose={() => setOpenFilterCol(null)}
        />
      )}

      {menu && (
        <div
          className="fixed z-50 min-w-[180px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131314] shadow-premium py-1 text-xs animate-fade-in"
          style={{ left: menu.x, top: menu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="w-full text-left px-3 py-2 font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80"
            onClick={() => { const m = rows.find((r) => r.id === menu.movId); if (m) onOpenEvidencias(m); setMenu(null); }}
          >
            Ver evidencias
          </button>
          <button
            type="button"
            className="w-full text-left px-3 py-2 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
            onClick={() => { onDeleteRequest(menu.movId); setMenu(null); }}
          >
            Eliminar movimiento
          </button>
        </div>
      )}
    </div>
  );
}
