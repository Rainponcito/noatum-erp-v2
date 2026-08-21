// Traduce GPS (lat/lng) a coordenadas del plano SVG del Mapa de Bodega
// (lib/warehouseZones.js) — funciones puras, sin librerías de mapas.
//
// Transformación afín y no solo escala+rotación porque el SVG trazado a
// mano casi nunca es proporcional al terreno real (el norte no coincide
// con "arriba" del dibujo). Con 3 puntos no colineales el ajuste es
// exacto; con 4+ se resuelve por mínimos cuadrados.
//
// mapX = a*lng + b*lat + c
// mapY = d*lng + e*lat + f

function solve3x3(A, y) {
  // Regla de Cramer — acá siempre son 3 incógnitas, nada más grande.
  const det3 = (m) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

  const D = det3(A);
  if (Math.abs(D) < 1e-12) return null; // colineales o degenerados

  const replaceCol = (m, col, vec) => m.map((row, i) => row.map((v, j) => (j === col ? vec[i] : v)));
  const Dx = det3(replaceCol(A, 0, y));
  const Dy = det3(replaceCol(A, 1, y));
  const Dz = det3(replaceCol(A, 2, y));
  return [Dx / D, Dy / D, Dz / D];
}

// Mínimos cuadrados vía ecuaciones normales: (AtA) x = At y.
function leastSquares3(rows, targetCol) {
  // rows: [[lng, lat, 1], ...], targetCol: [mapX_i] o [mapY_i]
  const AtA = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const Aty = [0, 0, 0];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    for (let a = 0; a < 3; a++) {
      Aty[a] += r[a] * targetCol[i];
      for (let b = 0; b < 3; b++) AtA[a][b] += r[a] * r[b];
    }
  }
  return solve3x3(AtA, Aty);
}

// `points`: [{ lat, lng, map_x, map_y }, ...], mínimo 3, no colineales.
// Devuelve { a, b, c, d, e, f } o null si no hay suficientes puntos
// válidos (o son colineales/degenerados).
export function fitAffineTransform(points) {
  const valid = (points || []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (valid.length < 3) return null;

  // Centrar lat/lng en su promedio antes de las ecuaciones normales — sin
  // esto, con coordenadas reales (lat≈-33, lng≈-70) el término "1" queda
  // gigante comparado con la variación real (centésimas de grado dentro
  // de una bodega) y se pierde precisión en punto flotante.
  const lngMean = valid.reduce((s, p) => s + p.lng, 0) / valid.length;
  const latMean = valid.reduce((s, p) => s + p.lat, 0) / valid.length;

  const rows = valid.map((p) => [p.lng - lngMean, p.lat - latMean, 1]);
  const xs = leastSquares3(rows, valid.map((p) => p.map_x));
  const ys = leastSquares3(rows, valid.map((p) => p.map_y));
  if (!xs || !ys) return null;

  const [a, b, cCentered] = xs;
  const [d, e, fCentered] = ys;
  // Deshacer el centrado: mapX = a*(lng-lngMean) + b*(lat-latMean) + c'
  //                            = a*lng + b*lat + (c' - a*lngMean - b*latMean)
  const c = cCentered - a * lngMean - b * latMean;
  const f = fCentered - d * lngMean - e * latMean;
  return { a, b, c, d, e, f };
}

export function applyTransform(transform, lat, lng) {
  if (!transform) return null;
  const { a, b, c, d, e, f } = transform;
  return { mapX: a * lng + b * lat + c, mapY: d * lng + e * lat + f };
}

// Hacia dónde apunta el norte real dentro del plano dibujado, en grados
// horarios desde arriba (0 = norte arriba del dibujo). El plano se dibujó
// a mano, no está necesariamente alineado con el norte real.
// (b, e) son las derivadas de mapX/mapY respecto a la latitud — moverse
// al norte es aumentar la latitud, así que ese vector ES "hacia el norte"
// en coordenadas del plano. Usado por el modo brújula (useDeviceHeading).
export function mapNorthBearingDeg(transform) {
  if (!transform) return null;
  const { b, e } = transform;
  if (!Number.isFinite(b) || !Number.isFinite(e) || (b === 0 && e === 0)) return null;
  // atan2(dx, -dy): arriba de la pantalla es 0°, grados crecen en sentido horario.
  return ((Math.atan2(b, -e) * 180) / Math.PI + 360) % 360;
}

// Convierte accuracy (metros) a radio en unidades de plano, para el
// círculo de incertidumbre — usa la transformación ya calibrada en vez de
// una fórmula genérica, así sale a la escala real del plano.
export function metersToMapRadius(transform, lat, lng, meters) {
  if (!transform || !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(meters) || meters <= 0) {
    return 0;
  }
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);
  const origin = applyTransform(transform, lat, lng);
  const north = applyTransform(transform, lat + meters / metersPerDegLat, lng);
  const east = applyTransform(transform, lat, lng + meters / metersPerDegLng);
  const dNorth = Math.hypot(north.mapX - origin.mapX, north.mapY - origin.mapY);
  const dEast = Math.hypot(east.mapX - origin.mapX, east.mapY - origin.mapY);
  return (dNorth + dEast) / 2;
}

// Ray-casting estándar. points en formato "x1,y1 x2,y2 ..." (ver warehouseZones.js).
export function pointInPolygon(point, pointsStr) {
  const poly = pointsStr.trim().split(' ').map((p) => p.split(',').map(Number));
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersects = (yi > point.y) !== (yj > point.y) &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

// null si cae fuera de todas — alguien cruzando un pasillo, no es un error.
export function resolveZone(mapX, mapY, zones) {
  for (const zone of zones) {
    if (zone.kind !== 'material' || !zone.points) continue;
    if (pointInPolygon({ x: mapX, y: mapY }, zone.points)) return zone.key;
  }
  return null;
}

// Fuera de este radio relativo al patio, la persona queda "en tránsito".
// 1.35 = un poco más allá del borde típico, tolera deriva de GPS.
export const ZONE_SCORE_MAX = 1.35;

// Decide el patio comparando contra los trazados caminados, pero NO por
// contención estricta de polígonos: el GPS puede desplazar una caminata
// entera varios metros por multipath cerca de contenedores/rejas, así que
// trazados vecinos terminan corridos y uno puede "pisar" el área del de al
// lado. Con contención estricta, el centro de un patio chico quedaba
// marcado en el patio grande de al lado sin arreglo posible.
//
// Se puntúa cada patio por cercanía relativa a su núcleo: distancia al
// centroide dividida por el "radio" típico del trazado. Gana el menor
// puntaje. El centro/radio salen del rectángulo que encierra el trazado,
// no del promedio de puntos (alguien caminando lento por un lado deja más
// puntos ahí y corre el promedio sin que se note por qué).
//
// Se exporta aparte de resolveZoneFromGpsPolygons para mostrar estos
// números en el diagnóstico de trazados del Mapa de Bodega.
export function scoreZonesFromGpsPolygons(lat, lng, polygonsByZoneKey) {
  const scores = [];
  for (const [zoneKey, puntos] of Object.entries(polygonsByZoneKey || {})) {
    if (!Array.isArray(puntos) || puntos.length < 3) continue;
    const lats = puntos.map((p) => p.lat);
    const lngs = puntos.map((p) => p.lng);
    const cLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const cLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
    // radio = media diagonal del rectángulo — dentro del patio el puntaje da <1, en el borde ~1.
    const radius = haversineMeters(Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)) / 2;
    if (!(radius > 0)) continue;
    const distM = haversineMeters(lat, lng, cLat, cLng);
    scores.push({ key: zoneKey, score: distM / radius, distM, radiusM: radius });
  }
  return scores.sort((a, b) => a.score - b.score);
}

export function resolveZoneFromGpsPolygons(lat, lng, polygonsByZoneKey) {
  const scores = scoreZonesFromGpsPolygons(lat, lng, polygonsByZoneKey);
  return scores.length > 0 && scores[0].score <= ZONE_SCORE_MAX ? scores[0].key : null;
}

// Posición dentro de un patio ya resuelto: mapea la proporción 0..1
// dentro del rectángulo del trazado caminado al rectángulo del dibujo en
// el plano. Mapeo local por patio, no depende de que el plano calce
// proporcionalmente con el predio completo. El clamp deja el punto apenas
// adentro del borde cuando el GPS cae un pelo afuera (ruido normal).
export function localZonePosition(lat, lng, puntos, drawnPointsStr) {
  if (!Array.isArray(puntos) || puntos.length < 3 || !drawnPointsStr) return null;
  const lats = puntos.map((p) => p.lat);
  const lngs = puntos.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const clamp = (v) => Math.min(0.97, Math.max(0.03, v));
  const nx = clamp((lng - minLng) / (maxLng - minLng || 1e-9));
  const ny = clamp((lat - minLat) / (maxLat - minLat || 1e-9));

  const drawn = drawnPointsStr.trim().split(' ').map((p) => p.split(',').map(Number));
  const xs = drawn.map(([x]) => x);
  const ys = drawn.map(([, y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  return {
    mapX: minX + nx * (maxX - minX),
    mapY: minY + (1 - ny) * (maxY - minY), // lat crece hacia el norte; y del plano crece hacia abajo
  };
}

// Haversine — usada para no retransmitir si la persona casi no se movió.
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const s1 = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s1)));
}
