import React, { useCallback, useMemo, useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { GridCellKind, CompactSelection } from '@glideapps/glide-data-grid';
import '@glideapps/glide-data-grid/dist/index.css';
import { formatDias, formatDisplay, displayNoatumCode } from '@/lib/helpers';
import { PAINT_PALETTE } from '@/lib/constants';
import GridFilterPopover from '@/components/ui/GridFilterPopover';

const PAINT_MAP = Object.fromEntries(PAINT_PALETTE.map((c) => [c.key, c]));

// El DataEditor toca `window` apenas se importa (mide fuentes, crea un
// canvas offscreen) — si Next.js lo trae en el render de servidor, la
// página entera revienta con "window is not defined". Cargarlo con
// ssr:false lo saca del bundle de servidor por completo; el resto del
// archivo (helpers, tipos) sí puede vivir en el módulo normal.
const DataEditor = dynamic(() => import('@glideapps/glide-data-grid').then((m) => m.DataEditor), { ssr: false });

const EDITABLE_FIELDS = new Set(['guia', 'descripcion', 'proveedor', 'tag', 'itemCode', 'ordenCompra', 'ubicacion', 'unidad', 'custodia', 'observaciones']);

// Mismos tonos que STOCK_STYLES/STATUS_STYLES (lib/constants.js) pero como
// color plano, porque el grid pinta el fondo de la celda directamente
// (igual que el condicional-format de Excel real) en vez de un badge con
// texto de Tailwind.
const STOCK_BG = {
  'Sin stock': 'rgba(244,63,94,0.14)',
  'Crítico': 'rgba(245,158,11,0.14)',
  'Disponible': 'rgba(16,185,129,0.12)',
};
const STOCK_FG = {
  'Sin stock': '#e11d48',
  'Crítico': '#d97706',
  'Disponible': '#059669',
};
const ESTADO_BG = {
  'Atrasado': 'rgba(244,63,94,0.14)',
  'Próximo': 'rgba(245,158,11,0.14)',
  'En Plazo': 'rgba(16,185,129,0.12)',
  'Entregado': 'rgba(100,116,139,0.14)',
  'Sin registro': 'rgba(14,165,233,0.14)',
  'No aplica': 'rgba(71,85,105,0.10)',
};
const ESTADO_FG = {
  'Atrasado': '#e11d48',
  'Próximo': '#d97706',
  'En Plazo': '#059669',
  'Entregado': '#475569',
  'Sin registro': '#0284c7',
  'No aplica': '#475569',
};

// Clasificación de preservación (columna 'clasificacion' — solo la usa
// Centro de Preservación, modo "materiales"; ver CentroPreservacionLista
// ClasificacionPill para los mismos 4 estados/colores en versión tarjeta).
const CLASIFICACION_LABEL = {
  REQUIERE: 'Requiere preservación',
  NO_REQUIERE: 'No requiere',
  CONTROL_INVENTARIO: 'Control de inventario',
};
const CLASIFICACION_BG = {
  REQUIERE: 'rgba(16,185,129,0.12)',
  NO_REQUIERE: 'rgba(100,116,139,0.14)',
  CONTROL_INVENTARIO: 'rgba(37,99,235,0.12)',
  PENDIENTE: 'rgba(245,158,11,0.14)',
};
const CLASIFICACION_FG = {
  REQUIERE: '#059669',
  NO_REQUIERE: '#475569',
  CONTROL_INVENTARIO: '#2563eb',
  PENDIENTE: '#d97706',
};

const FONT_SIZE_PX = { sm: '11px', md: '12px', lg: '14px' };

const LIGHT_THEME = {
  accentColor: '#2563eb',
  accentFg: '#ffffff',
  accentLight: 'rgba(37,99,235,0.1)',
  textDark: '#0f172a',
  textMedium: '#475569',
  textLight: '#94a3b8',
  textBubble: '#0f172a',
  bgIconHeader: '#64748b',
  fgIconHeader: '#ffffff',
  textHeader: '#334155',
  textHeaderSelected: '#ffffff',
  bgCell: '#ffffff',
  bgCellMedium: '#f8fafc',
  bgHeader: '#f1f5f9',
  bgHeaderHasFocus: '#e2e8f0',
  bgHeaderHovered: '#e2e8f0',
  bgBubble: '#f1f5f9',
  bgBubbleSelected: '#ffffff',
  bgSearchResult: '#fef9c3',
  borderColor: 'rgba(15,23,42,0.08)',
  drilldownBorder: 'rgba(15,23,42,0.2)',
  linkColor: '#2563eb',
  headerFontStyle: '700 12px',
  baseFontStyle: '12px',
  fontFamily: 'inherit',
};

const DARK_THEME = {
  ...LIGHT_THEME,
  accentColor: '#3b82f6',
  accentLight: 'rgba(59,130,246,0.16)',
  textDark: '#e2e8f0',
  textMedium: '#94a3b8',
  textLight: '#64748b',
  textBubble: '#e2e8f0',
  bgIconHeader: '#94a3b8',
  textHeader: '#cbd5e1',
  bgCell: '#0f172a',
  bgCellMedium: '#131c2e',
  bgHeader: '#1e293b',
  bgHeaderHasFocus: '#263548',
  bgHeaderHovered: '#263548',
  bgBubble: '#1e293b',
  bgBubbleSelected: '#0f172a',
  bgSearchResult: '#422006',
  borderColor: 'rgba(226,232,240,0.08)',
  drilldownBorder: 'rgba(226,232,240,0.25)',
  linkColor: '#60a5fa',
};

// Mismo patrón que noatum_density_changed (ver ItemsView.jsx): el tema
// vive en localStorage + un evento propio, no como prop, para no forzar
// un re-render del árbol pesado cuando cambia (ver comentario en
// AppContent.jsx). El grid es el único consumidor que necesita el valor
// real en JS (para el objeto `theme` de Glide), así que lee/escucha acá.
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

export default function ItemsGrid({
  rows,
  columns: colDefs,
  isAdmin,
  canDeleteSingle = isAdmin,
  threshold,
  selectedIds,
  onSelectionChange,
  onEditField,
  onOpenDetail,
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
  renderRowActions,
  onActionClick,
  rowTone,
  onEditStockMov,
}) {
  const isDark = useNoatumTheme();
  const theme = isDark ? DARK_THEME : LIGHT_THEME;
  const baseFontStyle = `${FONT_SIZE_PX[fontSize] || FONT_SIZE_PX.md}`;
  const contentAlign = align === 'left' || align === 'right' ? align : 'center';

  const columns = useMemo(() => colDefs.map((c) => ({
    title: c.label,
    id: c.key,
    width: c.width || 140,
    hasMenu: false,
  })), [colDefs]);

  const idToRowIndex = useMemo(() => {
    const map = new Map();
    rows.forEach((s, idx) => map.set(s.item.id, idx));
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
    const s = rows[row];
    if (!s) return { kind: GridCellKind.Loading, allowOverlay: false };
    const key = colDefs[col]?.key;
    const item = s.item;
    const paintKey = paintedColors?.[item.id];
    const paintColor = paintKey && PAINT_MAP[paintKey];
    const toneBg = rowTone === 'pending'
      ? 'rgba(245,158,11,0.16)'
      : rowTone === 'danger'
      ? 'rgba(244,63,94,0.16)'
      : rowTone === 'process'
      ? (s.estado === 'Próximo' ? 'rgba(245,158,11,0.14)' : s.estado === 'Atrasado' ? 'rgba(244,63,94,0.14)' : 'rgba(16,185,129,0.10)')
      : null;
    const paintOverride = paintColor ? { bgCell: isDark ? paintColor.canvasDark : paintColor.canvasLight } : toneBg ? { bgCell: toneBg } : null;

    if (key === 'id' || key === 'codigo') {
      return {
        kind: GridCellKind.Text,
        data: displayNoatumCode(item),
        displayData: displayNoatumCode(item),
        allowOverlay: false,
        readonly: true,
        contentAlign,
        themeOverride: { textDark: theme.linkColor, baseFontStyle: `700 ${baseFontStyle}`, ...paintOverride },
      };
    }
    if (key === 'stockInicial') {
      const val = s.stockInfo?.entradas ?? 0;
      return { kind: GridCellKind.Number, data: val, displayData: String(val), allowOverlay: false, readonly: true, contentAlign: 'center', themeOverride: { textDark: onEditStockMov ? theme.linkColor : undefined, baseFontStyle: onEditStockMov ? `700 ${baseFontStyle}` : baseFontStyle, ...paintOverride } };
    }
    if (key === 'egreso') {
      const val = s.stockInfo?.salidas ?? 0;
      return { kind: GridCellKind.Number, data: val, displayData: String(val), allowOverlay: false, readonly: true, contentAlign: 'center', themeOverride: { textDark: onEditStockMov ? theme.linkColor : undefined, baseFontStyle: onEditStockMov ? `700 ${baseFontStyle}` : baseFontStyle, ...paintOverride } };
    }
    if (key === 'stock') {
      const val = s.stockInfo?.actual ?? 0;
      const bg = val <= 0 ? STOCK_BG['Sin stock'] : val <= threshold ? STOCK_BG['Crítico'] : STOCK_BG['Disponible'];
      const fg = val <= 0 ? STOCK_FG['Sin stock'] : val <= threshold ? STOCK_FG['Crítico'] : STOCK_FG['Disponible'];
      return {
        kind: GridCellKind.Number, data: val, displayData: String(val), allowOverlay: false, readonly: true, contentAlign: 'center',
        themeOverride: { bgCell: bg, textDark: fg, baseFontStyle: `700 ${baseFontStyle}` },
      };
    }
    if (key === 'estadoStock') {
      const val = s.estadoStock || '';
      return {
        kind: GridCellKind.Text, data: val, displayData: val, allowOverlay: false, readonly: true, contentAlign: 'center',
        themeOverride: { bgCell: STOCK_BG[val], textDark: STOCK_FG[val], baseFontStyle: `700 ${baseFontStyle}` },
      };
    }
    if (key === 'estado') {
      return {
        kind: GridCellKind.Text, data: s.estado, displayData: s.estado, allowOverlay: false, readonly: true, contentAlign: 'center',
        themeOverride: { bgCell: ESTADO_BG[s.estado], textDark: ESTADO_FG[s.estado], baseFontStyle: `700 ${baseFontStyle}` },
      };
    }
    if (key === 'dias') {
      const txt = ['Atrasado', 'Próximo', 'En Plazo'].includes(s.estado) ? `${formatDisplay(s.fechaProxima)} (${formatDias(s.dias)})` : '—';
      return { kind: GridCellKind.Text, data: txt, displayData: txt, allowOverlay: false, readonly: true, contentAlign, themeOverride: { baseFontStyle, ...paintOverride } };
    }
    if (key === 'material') {
      const txt = item.descripcion || '—';
      // Descripción es texto libre, casi siempre más largo que la columna
      // — con el alineado centrado (el que trae por defecto el botón de
      // alinear, ver arriba) el texto se corta por ambos lados sin ningún
      // aviso, dejando ilegible justo el dato que identifica la fila. Se
      // fuerza a la izquierda siempre acá, sin importar el botón general.
      return { kind: GridCellKind.Text, data: txt, displayData: txt, allowOverlay: false, readonly: true, contentAlign: 'left', themeOverride: { baseFontStyle: `700 ${baseFontStyle}`, ...paintOverride } };
    }
    if (key === 'protocolo') {
      const txt = item.tipoResguardo || 'Sin protocolo';
      return { kind: GridCellKind.Text, data: txt, displayData: txt, allowOverlay: false, readonly: true, contentAlign, themeOverride: { baseFontStyle, ...paintOverride } };
    }
    if (key === 'responsable') {
      const txt = item.responsable || 'Cola compartida';
      return { kind: GridCellKind.Text, data: txt, displayData: txt, allowOverlay: false, readonly: true, contentAlign, themeOverride: { baseFontStyle, ...paintOverride } };
    }
    if (key === 'fechas') {
      const txt = s.fechaProxima ? `${formatDisplay(s.fechaProxima)} (${formatDias(s.dias)})` : '—';
      return { kind: GridCellKind.Text, data: txt, displayData: txt, allowOverlay: false, readonly: true, contentAlign: 'center', themeOverride: { baseFontStyle, ...paintOverride } };
    }
    if (key === 'evidencias') {
      const count = Number(s.fotoCount || 0);
      const txt = count ? `${count} foto(s)` : '0';
      return { kind: GridCellKind.Text, data: txt, displayData: txt, allowOverlay: false, readonly: true, contentAlign: 'center', themeOverride: { baseFontStyle: `700 ${baseFontStyle}`, ...paintOverride } };
    }
    if (key === 'clasificacion') {
      const value = item.clasificacionPreservacion || 'PENDIENTE';
      const label = CLASIFICACION_LABEL[value] || 'Pendiente';
      return {
        kind: GridCellKind.Text, data: label, displayData: label, allowOverlay: false, readonly: true, contentAlign: 'center',
        themeOverride: { bgCell: CLASIFICACION_BG[value], textDark: CLASIFICACION_FG[value], baseFontStyle: `700 ${baseFontStyle}` },
      };
    }
    if (key === 'acciones') {
      return {
        kind: GridCellKind.Text,
        data: '',
        displayData: '',
        allowOverlay: false,
        readonly: true,
        contentAlign: 'center',
        themeOverride: { baseFontStyle, ...paintOverride },
      };
    }

    const editable = EDITABLE_FIELDS.has(key);
    const value = item[key] || '';
    // Mismo criterio que 'material' arriba: texto libre largo (Descripción,
    // Observaciones) siempre a la izquierda, nunca centrado/derecha, o se
    // corta por ambos lados en columnas angostas sin ningún aviso.
    const isLongText = key === 'descripcion' || key === 'observaciones';
    return {
      kind: GridCellKind.Text,
      data: value,
      displayData: value || '—',
      allowOverlay: editable,
      readonly: !editable,
      contentAlign: isLongText ? 'left' : contentAlign,
      themeOverride: { baseFontStyle, ...paintOverride },
    };
  }, [rows, colDefs, threshold, theme, contentAlign, baseFontStyle, paintedColors, isDark]);

  const applyCellEdit = useCallback(([col, row], newValue) => {
    const key = colDefs[col]?.key;
    const s = rows[row];
    if (!s || !EDITABLE_FIELDS.has(key)) return;
    const nextVal = newValue.data ?? '';
    if ((s.item[key] || '') === nextVal) return;
    onEditField(s.item, key, nextVal);
  }, [rows, colDefs, onEditField]);

  const handleCellEdited = useCallback((cell, newValue) => {
    applyCellEdit(cell, newValue);
  }, [applyCellEdit]);

  // Pegar sobre un rango o arrastrar el "fill handle" (relleno tipo Excel)
  // edita varias celdas a la vez — a diferencia de una edición simple,
  // esto llega acá en vez de por onCellEdited. Cada celda se persiste con
  // la misma función (una request PUT por fila tocada).
  const handleCellsEdited = useCallback((items) => {
    for (const { location, value } of items) {
      applyCellEdit(location, value);
    }
    return true;
  }, [applyCellEdit]);

  const handleCellClicked = useCallback(([col, row], event) => {
    const key = colDefs[col]?.key;
    if (key === 'acciones') {
      const s = rows[row];
      if (!s) return;
      // Sin permiso de clasificar (ver isAdmin más abajo / CLASSIFICATION_ROLES
      // en lib/permissions.js) la celda dibuja un botón "Ver ficha" en vez de
      // los 3 íconos de clasificación (ver handleDrawCell) — acá el clic hace
      // lo mismo que clickear el código: abre la ficha.
      if (!isAdmin) {
        onOpenDetail(s.item.id);
        return;
      }
      const size = 24;
      const gap = 8;
      const total = 3 * size + 2 * gap;
      const startX = Math.max(8, ((event?.bounds?.width || 0) - total) / 2);
      const x = event.localEventX - startX;
      const slot = Math.floor(x / (size + gap));
      const inside = slot >= 0 && slot <= 2 && x - slot * (size + gap) <= size;
      if (inside) onActionClick?.(s.item, slot === 0 ? 'REQUIERE' : slot === 1 ? 'NO_REQUIERE' : 'CONTROL_INVENTARIO');
      return;
    }
    // Clickear Código o Descripción (esta última solo en Preservación,
    // clave 'material' — ahí es de solo lectura) abre la ficha completa:
    // es la forma de ver el texto entero cuando no entra en la celda. En
    // Materiales/Stock la clave es 'descripcion' y SÍ es editable (ver
    // EDITABLE_FIELDS) — ahí a propósito NO se intercepta el clic, para no
    // taparle el gesto de doble clic para editar (que además ya muestra
    // el texto completo en el editor).
    if (key === 'id' || key === 'codigo' || key === 'material') {
      const s = rows[row];
      if (s) onOpenDetail(s.item.id);
      return;
    }
    // "Stock inicial" (cantidad recibida) y "Egreso" (cantidad
    // despachada) son sumas de los movimientos de ese material — clic
    // abre el o los movimientos detrás de esa suma para corregir la
    // cantidad ahí (ver EditarCantidadModal en ItemsView.jsx); el stock
    // se recalcula solo apenas se guarda, es la misma cuenta de siempre.
    if ((key === 'stockInicial' || key === 'egreso') && onEditStockMov) {
      const s = rows[row];
      if (s) onEditStockMov(s.item, key === 'stockInicial' ? 'Entrada' : 'Salida');
    }
  }, [rows, colDefs, onOpenDetail, onActionClick, isAdmin, onEditStockMov]);

  const [menu, setMenu] = useState(null); // { x, y, itemId }
  const handleCellContextMenu = useCallback(([, row], event) => {
    const s = rows[row];
    if (!s) return;
    event.preventDefault?.();
    setMenu({ x: event.bounds ? event.bounds.x + event.localEventX : event.clientX || 0, y: event.bounds ? event.bounds.y + event.localEventY : event.clientY || 0, itemId: s.item.id });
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
    sel.rows.toArray().forEach((idx) => { const s = rows[idx]; if (s) ids.push(s.item.id); });
    onSelectionChange(ids);
  }, [rows, onSelectionChange]);

  const handleColumnResize = useCallback((column, newSize) => {
    onColumnResize?.(column.id, newSize);
  }, [onColumnResize]);

  const handleColumnMoved = useCallback((startIndex, endIndex) => {
    onColumnMoved?.(startIndex, endIndex);
  }, [onColumnMoved]);

  // Filtro nativo por columna: clic en cualquier parte del encabezado abre
  // el menú pro de filtro/orden. Antes el header ordenaba directo y el
  // filtro quedaba escondido en el ícono chico; eso se sentía raro.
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
  const [openFilterCol, setOpenFilterCol] = useState(null); // { colIndex, anchor }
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

  // GDG solo muestra el ícono de menú al hover. Lo dibujamos siempre para
  // dejar claro que cada encabezado abre filtro/orden avanzado.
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

  // GDG solo redibuja una celda cuando algo la "daña" (hover, scroll,
  // edición) — cambiar headerAlign no toca ninguna celda, así que el
  // nuevo drawHeader centrado no se pintaría hasta el próximo hover
  // manual. Se fuerza el redibujo explícito de todos los encabezados acá.
  const editorRef = useRef(null);
  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.updateCells(colDefs.map((_, i) => ({ cell: [i, -1] })));
  }, [headerAlign, colDefs, columnFilters, sortKey]);

  const handleDrawCell = useCallback((args, drawContent) => {
    const key = colDefs[args.col]?.key;
    if (key !== 'acciones') {
      drawContent();
      return;
    }

    const { ctx, rect } = args;

    // Antes se dibujaban los 3 íconos de clasificación para CUALQUIER
    // rol, pero solo hacían algo si tenías permiso (ver handleCellClicked
    // e isAdmin = canClassify en CentroPreservacionLista) — para un rol
    // sin permiso (ej. Soporte) se veían clickeables y no hacían nada:
    // "esos 3 botones no funcionan". Mismo criterio que ya usaba la vista
    // de tabla/tarjeta (RowActions/MaterialCard): sin permiso, un único
    // botón "Ver ficha" que sí funciona para cualquier rol.
    if (!isAdmin) {
      const label = 'Ver ficha';
      const w = 84;
      const h = 24;
      const x = rect.x + (rect.width - w) / 2;
      const y = rect.y + (rect.height - h) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 7);
      ctx.fillStyle = '#f1f5f9';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.font = `700 11px "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + w / 2, y + h / 2);
      ctx.restore();
      return;
    }

    const actions = [
      { label: '✓', bg: '#dcfce7', fg: '#047857', border: '#86efac' },
      { label: '×', bg: '#f1f5f9', fg: '#475569', border: '#cbd5e1' },
      { label: 'CI', bg: '#dbeafe', fg: '#2563eb', border: '#93c5fd' },
    ];
    const size = 24;
    const gap = 8;
    const total = actions.length * size + (actions.length - 1) * gap;
    const startX = rect.x + Math.max(8, (rect.width - total) / 2);
    const y = rect.y + (rect.height - size) / 2;

    ctx.save();
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      const x = startX + i * (size + gap);
      ctx.beginPath();
      ctx.roundRect(x, y, size, size, 7);
      ctx.fillStyle = action.bg;
      ctx.fill();
      ctx.strokeStyle = action.border;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = action.fg;
      ctx.font = `800 ${action.label === 'CI' ? 10 : 15}px "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(action.label, x + size / 2, y + size / 2 + (action.label === '×' ? -1 : 0));
    }
    ctx.restore();
  }, [colDefs, isAdmin]);

  return (
    <div ref={gridWrapperRef} className="relative erp-table-shell rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800" style={{ height: 640 }}>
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
        drawCell={handleDrawCell}
        rowMarkers={isAdmin ? { kind: 'both', checkboxStyle: 'square', width: 38 } : 'number'}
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
          className="fixed z-50 min-w-[200px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131314] shadow-premium py-1 text-xs animate-fade-in"
          style={{ left: menu.x, top: menu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {renderRowActions ? (
            renderRowActions(menu.itemId, () => setMenu(null))
          ) : (
            <>
              <button
                type="button"
                className="w-full text-left px-3 py-2 font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80"
                onClick={() => { onOpenDetail(menu.itemId); setMenu(null); }}
              >
                Ver detalle
              </button>
              {canDeleteSingle && (
                <button
                  type="button"
                  className="w-full text-left px-3 py-2 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  onClick={() => { onDeleteRequest(menu.itemId); setMenu(null); }}
                >
                  Eliminar material
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
