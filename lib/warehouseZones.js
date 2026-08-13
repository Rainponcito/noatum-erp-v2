// Zonas físicas de la bodega, trazadas a mano en base al letrero real de
// layout de la bodega (patios P1/P2/P3, Gasco, Syncore, Maniobras). Se
// dibujan como un plano vectorial propio (sin foto de fondo) — más
// liviano, más nítido en celular y no depende de mantener una imagen
// escaneada sincronizada con los polígonos.
//
// Esta constante es la semilla inicial y el "de vuelta a fábrica" de los
// patios/zonas — la fuente de verdad EN VIVO es la tabla bodega_zonas
// (ver 2026_mapa_bodega_zonas.sql), que un admin puede editar desde el
// Mapa de Bodega (crear/borrar/renombrar/redibujar patios). Si esa tabla
// todavía no existe o está vacía (recién clonado el repo, migración sin
// correr), todo lo que consume zonas cae en esta lista hardcodeada como
// respaldo — por eso las funciones de acá (getZoneByKey, parseUbicacion,
// isValidUbicacion) aceptan una lista de zonas opcional en vez de leer
// siempre esta constante: quien las llama le pasa la lista vigente
// (bodega_zonas si hay, si no esta constante).
//
// `kind`:
//   'material'    → zona real de almacenaje, destino válido de un
//                   cambio de ubicación (ver app/api/cambios-ubicacion).
//   'no-material' → área de terceros dentro del predio (Gasco, Syncore)
//                   — se dibuja para dar contexto pero nunca es destino
//                   de un material.
//   'building'    → edificio/instalación (Maniobras, Insumos,
//                   Preservación) — igual que 'no-material', solo
//                   contexto visual.
//   'landmark'    → punto de referencia sin polígono (ej. punto de
//                   encuentro de emergencia), se marca como ícono, no
//                   como zona clickeable.
export const VIEWBOX = { width: 1450, height: 2000 };

// Colores por grupo de patio, para que el plano se lea de un vistazo sin
// necesitar leer cada etiqueta — mismo criterio de paleta que el resto
// de la app (azul/esmeralda/ámbar).
export const GROUP_COLORS = {
  P1: { fill: 'rgba(37,99,235,0.30)', fillEmpty: 'rgba(37,99,235,0.12)', stroke: '#2563eb', text: '#1e3a8a' },
  P2: { fill: 'rgba(16,185,129,0.30)', fillEmpty: 'rgba(16,185,129,0.12)', stroke: '#059669', text: '#065f46' },
  P3: { fill: 'rgba(245,158,11,0.30)', fillEmpty: 'rgba(245,158,11,0.14)', stroke: '#d97706', text: '#92400e' },
  P4: { fill: 'rgba(219,39,119,0.30)', fillEmpty: 'rgba(219,39,119,0.12)', stroke: '#db2777', text: '#831843' },
  P5: { fill: 'rgba(124,58,237,0.30)', fillEmpty: 'rgba(124,58,237,0.12)', stroke: '#7c3aed', text: '#4c1d95' },
  OTRO: { fill: 'rgba(100,116,139,0.10)', fillEmpty: 'rgba(100,116,139,0.10)', stroke: '#64748b', text: '#334155' },
};

export const WAREHOUSE_ZONES = [
  // --- Ampliación del predio (P4A / P4B / P4C / P5) — agregados en base a
  // la foto aérea de referencia con los polígonos reales pintados sobre el
  // terreno. Quedan pegados al lado derecho de P2-C/P2-D/P1-C (que es
  // donde están de verdad, cruzando el camino hacia el noreste), no
  // flotando arriba del resto del plano. Las formas respetan la
  // orientación real (P4A/P5 levemente rotados respecto al resto de la
  // grilla) pero siguen siendo una traza aproximada a mano — para que la
  // ubicación en vivo (GPS) sea exacta en estos 4 patios hace falta
  // trazarlos caminando su borde real (ver "Trazar patios (GPS)" en el
  // Mapa de Bodega).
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

// Respaldo estático — se usa solo si bodega_zonas todavía no cargó (ver
// comentario arriba). El resto de la app usa `effectiveZones` /
// `materialZoneKeys` que expone LiveLocationContext, no esto directo.
export const MATERIAL_ZONE_KEYS = WAREHOUSE_ZONES.filter((z) => z.kind === 'material').map((z) => z.key);

export function getZoneByKey(key, zones = WAREHOUSE_ZONES) {
  return zones.find((z) => z.key === key) || null;
}

// Convierte el string "x,y x,y x,y" que usa zone.points a un array de
// {x,y} y viceversa — lo usa el editor de forma del Mapa de Bodega
// (arrastrar vértices) para poder manipular los puntos como objetos y
// después volver a guardarlos en el mismo formato de texto.
export function parsePoints(pointsStr) {
  return String(pointsStr || '').trim().split(/\s+/).filter(Boolean).map((p) => {
    const [x, y] = p.split(',').map(Number);
    return { x, y };
  });
}

export function serializePoints(points) {
  return points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
}

function zoneBounds(zone) {
  if (!zone?.points) return null;
  const pairs = zone.points.trim().split(' ').map((p) => p.split(',').map(Number));
  const xs = pairs.map(([x]) => x);
  const ys = pairs.map(([, y]) => y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// Elige filas x columnas para subdividir un patio en celdas — probando
// combinaciones y quedándose con la que da celdas más cuadradas (nunca
// alargadas de más), entre 2 y 6 celdas en total. Nunca devuelve 1x1:
// las celdas existen para dar más detalle que "todo el patio", así que
// siempre parten en al menos 2.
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

// Subdivide un patio en una grilla de celdas — para ubicar un material
// con más detalle que "todo el patio" (ej. "P1-A-2"). Las dimensiones de
// la grilla se calculan solas a partir de la forma real de cada patio
// (uno angosto y largo queda en franjas, uno casi cuadrado queda 2x2),
// en vez de un número fijo de celdas para todos.
export function zoneCells(zone) {
  const bounds = zoneBounds(zone);
  if (!bounds) return { rows: 0, cols: 0, cells: [], bounds: null };
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const { rows, cols } = bestGrid(width, height);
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
  return { rows, cols, cells, bounds };
}

// Separa una ubicación guardada ("P1-A" o "P1-A-2") en su patio base y,
// si tiene, el número de celda — para poder seguir agrupando/contando
// materiales por patio sin importar si tienen celda asignada. Cualquier
// otro texto (ej. una ubicación cargada a mano fuera del mapa, tipo
// "Bodega A") vuelve tal cual, sin celda.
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

// Centroide simple (promedio de vértices) — suficiente para centrar la
// etiqueta de texto de cada zona, no hace falta el centroide geométrico
// exacto de un polígono para esto.
export function zoneCentroid(zone) {
  if (zone.marker) return zone.marker;
  if (!zone.points) return { x: 0, y: 0 };
  const pairs = zone.points.trim().split(' ').map((p) => p.split(',').map(Number));
  const x = pairs.reduce((sum, [px]) => sum + px, 0) / pairs.length;
  const y = pairs.reduce((sum, [, py]) => sum + py, 0) / pairs.length;
  return { x, y };
}
