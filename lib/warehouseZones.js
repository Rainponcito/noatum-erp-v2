// zonas trazadas a mano sobre el letrero real de la bodega (P1/P2/P3, Gasco,
// Syncore, Maniobras). Plano vectorial propio, sin foto de fondo.
//
// esta constante es la semilla / "de vuelta a fábrica". la fuente de verdad
// en vivo es la tabla bodega_zonas (2026_mapa_bodega_zonas.sql) — si no existe
// o está vacía todavía, todo cae acá como respaldo. por eso getZoneByKey,
// parseUbicacion, isValidUbicacion reciben la lista de zonas como parámetro
// en vez de leer siempre esta constante.
//
// kind: 'material' = destino válido de un cambio de ubicación. 'no-material' =
// terceros dentro del predio (Gasco, Syncore), solo contexto. 'building' =
// igual, contexto visual. 'landmark' = ícono sin polígono (punto de encuentro).
// 'contenedor' = como 'material' (también es destino válido), pero anidado
// dentro de un patio (parent_zone_key) y con una cantidad EXACTA de racks
// (campo `racks`, obligatorio) en vez de la grilla automática de zoneCells.
// un patio normal ('material') también puede tener `racks` puesto a mano
// (opcional) para el mismo efecto — sin eso, sigue cayendo en la grilla
// automática de siempre (bestGrid, 2 a 6 celdas según la forma).
export const VIEWBOX = { width: 1450, height: 2000 };

// un color por grupo de patio, para leer el plano sin tener que leer cada etiqueta
export const GROUP_COLORS = {
  P1: { fill: 'rgba(37,99,235,0.30)', fillEmpty: 'rgba(37,99,235,0.12)', stroke: '#2563eb', text: '#1e3a8a' },
  P2: { fill: 'rgba(16,185,129,0.30)', fillEmpty: 'rgba(16,185,129,0.12)', stroke: '#059669', text: '#065f46' },
  P3: { fill: 'rgba(245,158,11,0.30)', fillEmpty: 'rgba(245,158,11,0.14)', stroke: '#d97706', text: '#92400e' },
  P4: { fill: 'rgba(219,39,119,0.30)', fillEmpty: 'rgba(219,39,119,0.12)', stroke: '#db2777', text: '#831843' },
  P5: { fill: 'rgba(124,58,237,0.30)', fillEmpty: 'rgba(124,58,237,0.12)', stroke: '#7c3aed', text: '#4c1d95' },
  OTRO: { fill: 'rgba(100,116,139,0.10)', fillEmpty: 'rgba(100,116,139,0.10)', stroke: '#64748b', text: '#334155' },
};

export const WAREHOUSE_ZONES = [
  // --- Ampliación (P4A/P4B/P4C/P5), de la foto aérea con los polígonos reales.
  // Van pegados a la derecha de P2-C/P2-D/P1-C, que es donde están de verdad
  // (cruzando el camino al noreste). Es traza aproximada a mano — para GPS
  // exacto hay que trazarlos caminando el borde real ("Trazar patios (GPS)").
  { key: 'P4C', label: 'P4C', descripcion: 'Patio 4 — fila C', group: 'P4', kind: 'material', points: '935,600 1195,570 1195,770 935,770' },
  { key: 'P4B', label: 'P4B', descripcion: 'Patio 4 — fila B', group: 'P4', kind: 'material', points: '935,430 1020,410 1020,595 935,600' },
  { key: 'P4A', label: 'P4A', descripcion: 'Patio 4 — fila A', group: 'P4', kind: 'material', points: '1030,400 1375,340 1375,565 1030,560' },
  { key: 'P5', label: 'P5', descripcion: 'Patio 5', group: 'P5', kind: 'material', points: '1300,60 1430,40 1430,320 1300,335' },

  // --- Fila superior (P3-A / P2-A / P2-B / P2-C) ---
  { key: 'P3-A', label: 'P3-A', descripcion: 'Patio 3 — fila A', group: 'P3', kind: 'material', points: '40,572 357,572 357,718 40,718' },
  { key: 'P2-A', label: 'P2-A', descripcion: 'Precast', group: 'P2', kind: 'material', points: '365,572 483,572 483,718 365,718' },
  { key: 'P2-B', label: 'P2-B', descripcion: 'Precast', group: 'P2', kind: 'material', points: '578,572 708,572 708,718 578,718' },
  { key: 'P2-C', label: 'P2-C', descripcion: 'Precast', group: 'P2', kind: 'material', points: '715,572 895,572 895,718 715,718' },

  // --- P2-D y P1-C (columna derecha) ---
  { key: 'P2-D', label: 'P2-D', descripcion: 'Spool', group: 'P2', kind: 'material', points: '715,718 895,718 895,762 715,762' },
  { key: 'P1-C', label: 'P1-C', descripcion: 'Contenedores para suministros Bosch', group: 'P1', kind: 'material', points: '715,762 895,762 895,1235 715,1235' },

  // --- Franja media (P3-B / P3-C / P1-B / P1-E) ---
  { key: 'P3-B', label: 'P3-B', descripcion: 'Patio 3 — fila B', group: 'P3', kind: 'material', points: '40,785 165,785 165,1090 40,1090' },
  { key: 'P3-C', label: 'P3-C', descripcion: 'Patio 3 — fila C', group: 'P3', kind: 'material', points: '172,785 292,785 292,1090 172,1090' },
  { key: 'P1-B', label: 'P1-B', descripcion: 'Material eléctrico / mecánico', group: 'P1', kind: 'material', points: '362,780 483,780 483,905 362,905' },
  { key: 'P1-E', label: 'P1-E', descripcion: 'Suministros Servin / Spool Enerxon', group: 'P1', kind: 'material', points: '525,780 708,780 708,1075 525,1075' },

  // --- P1-A (bajo P1-B) ---
  { key: 'P1-A', label: 'P1-A', descripcion: 'Material Noatum', group: 'P1', kind: 'material', points: '362,955 483,955 483,1090 362,1090' },

  // --- Fila inferior ---
  { key: 'P1-D', label: 'P1-D', descripcion: 'Material Bosch', group: 'P1', kind: 'material', points: '605,1250 718,1250 718,1583 605,1583' },

  // --- Áreas de contexto (no son destino de materiales) ---
  { key: 'GASCO', label: 'GASCO', descripcion: 'Área Gasco', group: 'OTRO', kind: 'no-material', points: '15,1195 262,1195 262,1425 15,1425' },
  { key: 'SYNCORE', label: 'SYNCORE', descripcion: 'Área Syncore', group: 'OTRO', kind: 'no-material', points: '715,1250 903,1250 903,1425 715,1425' },
  { key: 'MANIOBRAS', label: 'Maniobras / Insumos / Preservación', descripcion: 'Edificio Maniobras, Insumos y Preservación', group: 'OTRO', kind: 'building', points: '385,1170 558,1170 558,1250 385,1250' },
];

// respaldo estático, solo si bodega_zonas no cargó todavía. el resto de la app
// usa effectiveZones/materialZoneKeys de LiveLocationContext, no esto directo
export const MATERIAL_ZONE_KEYS = WAREHOUSE_ZONES.filter((z) => z.kind === 'material').map((z) => z.key);

export function getZoneByKey(key, zones = WAREHOUSE_ZONES) {
  return zones.find((z) => z.key === key) || null;
}

// "x,y x,y x,y" <-> [{x,y}], para el editor de forma (arrastrar vértices)
export function parsePoints(pointsStr) {
  return String(pointsStr || '').trim().split(/\s+/).filter(Boolean).map((p) => {
    const [x, y] = p.split(',').map(Number);
    return { x, y };
  });
}

export function serializePoints(points) {
  return points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
}

// exportada para el zoom del mapa (MapaBodegaView encuadra el SVG a estos
// límites, en las mismas coordenadas VIEWBOX que todo lo demás)
export function zoneBounds(zone) {
  if (!zone?.points) return null;
  const pairs = zone.points.trim().split(' ').map((p) => p.split(',').map(Number));
  const xs = pairs.map(([x]) => x);
  const ys = pairs.map(([, y]) => y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// prueba combinaciones de filas x columnas (2 a 6 celdas) y se queda con la
// más cuadrada. nunca 1x1, para eso ya está "todo el patio"
function bestGrid(width, height) {
  let best = { rows: 1, cols: 2, score: Infinity };
  for (let rows = 1; rows <= 4; rows++) {
    for (let cols = 1; cols <= 4; cols++) {
      const total = rows * cols;
      if (total < 2 || total > 6) continue;
      const score = Math.abs(Math.log((width / cols) / (height / rows)));
      if (score < best.score) best = { rows, cols, score };
    }
  }
  return { rows: best.rows, cols: best.cols };
}

// layout de N celdas en fila (con wrap si no entran todas en una fila sola) —
// a diferencia de bestGrid, acá el número de celdas NO se adivina por forma,
// viene dado (racks reales de un contenedor, ver zone.racks más abajo)
function exactGrid(n, width, height) {
  const aspect = width / Math.max(height, 1);
  // cuántas columnas conviene para que las celdas queden lo más parecido a
  // cuadradas posible, dado el aspecto real del contenedor
  const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * aspect))));
  const rows = Math.ceil(n / cols);
  return { rows, cols };
}

// para ubicaciones tipo "P1-A-2". la grilla se ajusta a la forma real del
// patio (uno angosto queda en franjas, uno cuadrado queda 2x2) — salvo que
// la zona tenga zone.racks puesto a mano (obligatorio en un contenedor,
// opcional en un patio normal), en cuyo caso la cantidad de celdas es
// exacta, no adivinada
export function zoneCells(zone) {
  const bounds = zoneBounds(zone);
  if (!bounds) return { rows: 0, cols: 0, cells: [], bounds: null };
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const { rows, cols } = zone.racks > 0
    ? exactGrid(zone.racks, width, height)
    : bestGrid(width, height);
  const cellW = width / cols;
  const cellH = height / rows;
  const cells = [];
  let n = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x1 = bounds.minX + c * cellW;
      const y1 = bounds.minY + r * cellH;
      cells.push({
        key: `${zone.key}-${n}`,
        index: n,
        points: `${x1},${y1} ${x1 + cellW},${y1} ${x1 + cellW},${y1 + cellH} ${x1},${y1 + cellH}`,
        cx: x1 + cellW / 2,
        cy: y1 + cellH / 2,
      });
      n += 1;
    }
  }
  // exactGrid puede pasarse por rows*cols (ej. 8 racks -> 3x3=9): recorta al
  // número real, nunca inventa una celda de más
  const trimmed = zone.racks > 0 ? cells.slice(0, zone.racks) : cells;
  return { rows, cols, cells: trimmed, bounds };
}

// "P1-A" o "P1-A-2" -> {zoneKey, cellIndex}. texto libre tipo "Bodega A" vuelve
// tal cual, sin celda
export function parseUbicacion(value, materialZoneKeys = MATERIAL_ZONE_KEYS) {
  const raw = String(value || '').trim().toUpperCase();
  const match = raw.match(/^(.+)-(\d+)$/);
  if (match && materialZoneKeys.includes(match[1])) {
    return { zoneKey: match[1], cellIndex: Number(match[2]) };
  }
  return { zoneKey: raw, cellIndex: null };
}

export function isValidUbicacion(value, zones = WAREHOUSE_ZONES) {
  const materialZoneKeys = zones.filter((z) => z.kind === 'material').map((z) => z.key);
  const { zoneKey, cellIndex } = parseUbicacion(value, materialZoneKeys);
  if (!materialZoneKeys.includes(zoneKey)) return false;
  if (cellIndex == null) return true;
  const zone = getZoneByKey(zoneKey, zones);
  return cellIndex >= 1 && cellIndex <= zoneCells(zone).cells.length;
}

// promedio de vértices, no el centroide geométrico exacto — alcanza para centrar la etiqueta
export function zoneCentroid(zone) {
  if (zone.marker) return zone.marker;
  if (!zone.points) return { x: 0, y: 0 };
  const pairs = zone.points.trim().split(' ').map((p) => p.split(',').map(Number));
  const x = pairs.reduce((sum, [px]) => sum + px, 0) / pairs.length;
  const y = pairs.reduce((sum, [, py]) => sum + py, 0) / pairs.length;
  return { x, y };
}
