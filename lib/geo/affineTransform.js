// Traduce coordenadas GPS reales (lat/lng) a coordenadas del plano SVG
// del Mapa de Bodega (ver lib/warehouseZones.js) — funciones puras, sin
// dependencias externas (nada de librerías de mapas ni de pago).
//
// Por qué una transformación afín y no solo escala+rotación: la bodega
// trazada a mano en el SVG casi nunca es un rectángulo perfectamente
// proporcional al terreno real medido en GPS (el norte real no coincide
// con "arriba" del dibujo, y las distancias en grados de latitud/longitud
// no son uniformes). Con 3 puntos de referencia no colineales el ajuste
// es exacto; con 4+ se resuelve por mínimos cuadrados, más robusto ante
// una sola lectura GPS con error.
//
// mapX = a*lng + b*lat + c
// mapY = d*lng + e*lat + f

function solve3x3(A, y) {
  // Regla de Cramer para un sistema 3x3 — suficiente acá, nunca hace
  // falta resolver sistemas más grandes que 3 incógnitas.
  const det3 = (m) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

  const D = det3(A);
  if (Math.abs(D) < 1e-12) return null; // puntos colineales o degenerados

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

  // Centrar lat/lng en su promedio antes de armar las ecuaciones
  // normales — sin esto, con coordenadas reales (ej. lat≈-33, lng≈-70)
  // el término "1" de cada fila queda con una magnitud enorme comparado
  // con la variación real entre puntos (unas pocas centésimas de grado
  // dentro de UNA bodega), y las ecuaciones normales pierden precisión
  // en punto flotante — un ajuste que en teoría debería ser exacto
  // terminaba con error visible. Centrando, la matriz queda bien
  // condicionada sin importar en qué parte del mundo esté la bodega.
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

// Hacia dónde "apunta" el norte real DENTRO del plano dibujado, en
// grados medidos en sentido horario desde arriba de la pantalla (0 =
// el norte queda arriba del plano tal cual está dibujado, 90 = el norte
// queda hacia la derecha del dibujo, etc.) — el plano se dibujó a mano
// en base a un letrero/foto, no tiene por qué estar alineado con el
// norte real.
//
// Se calcula de la parte lineal de la transformación afín (coeficientes
// b y e, las derivadas de mapX/mapY respecto a la latitud): moverse
// hacia el norte real es aumentar la latitud, así que (b, e) es
// literalmente el vector "hacia el norte" en coordenadas del plano.
// Usado por el "modo brújula" del Mapa de Bodega para rotar el plano
// según hacia dónde está mirando la persona (ver useDeviceHeading).
export function mapNorthBearingDeg(transform) {
  if (!transform) return null;
  const { b, e } = transform;
  if (!Number.isFinite(b) || !Number.isFinite(e) || (b === 0 && e === 0)) return null;
  // atan2(dx, -dy): "arriba de la pantalla" (dy negativo) es el 0°, y
  // los grados crecen en sentido horario — mismo criterio que el resto
  // del código de patios (ver resolveZoneFromGpsPolygons/scoring).
  return ((Math.atan2(b, -e) * 180) / Math.PI + 360) % 360;
}

// Convierte el `accuracy` (radio de error en metros) que reporta el GPS
// del navegador a un radio en "unidades de plano", para dibujar el
// círculo de incertidumbre alrededor del punto en vivo — reutiliza la
// misma transformación ya calibrada (en vez de una fórmula genérica de
// grados↔metros) para que el círculo salga a la escala real del plano,
// sea cual sea la escala u orientación con que haya quedado el ajuste.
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

// Ray-casting estándar — `points` en el mismo formato "x1,y1 x2,y2 ..."
// que usa lib/warehouseZones.js.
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

// Devuelve la clave de la primera zona (kind='material') cuyo polígono
// contiene el punto, o null si cae fuera de todas (ej. alguien cruzando
// un pasillo entre patios — "en tránsito", no es un error).
export function resolveZone(mapX, mapY, zones) {
  for (const zone of zones) {
    if (zone.kind !== 'material' || !zone.points) continue;
    if (pointInPolygon({ x: mapX, y: mapY }, zone.points)) return zone.key;
  }
  return null;
}

// Fuera de este radio relativo al tamaño del patio, la persona se
// considera "en tránsito" (no asignada a ningún patio). 1.35 = un poco
// más allá del borde típico, para tolerar deriva del GPS sin asignar a
// alguien que camina por un pasillo lejos de todo.
export const ZONE_SCORE_MAX = 1.35;

// Decide en qué patio está una lectura GPS comparándola contra los
// trazados reales caminados (ver bodega_zona_poligonos) — pero NO por
// contención estricta de polígonos. La razón: el GPS puede desplazar una
// caminata ENTERA varios metros respecto a otra hecha en otro momento
// (deriva por multipath cerca de contenedores/rejas), así que los
// trazados de patios vecinos terminan corridos entre sí y un trazado
// puede "pisar" el área real del de al lado. Con contención estricta,
// alguien parado en pleno centro de un patio chico quedaba marcado en el
// patio grande cuyo trazado corrido lo cubría — sin arreglo posible por
// más veces que se volviera a trazar.
//
// En cambio se puntúa cada patio por cercanía RELATIVA a su núcleo:
// distancia al centroide del trazado dividida por el "radio" típico de
// ese trazado (distancia promedio del centroide a sus puntos). Gana el
// menor puntaje — parado en el centro del patio chico, su puntaje es
// mucho menor que el del grande aunque el trazado del grande te
// contenga. Tolerante a la deriva y sin casos imposibles por solape.
// Puntaje de cada patio trazado para una lectura GPS, ordenado de mejor
// a peor. El centro y el radio salen del RECTÁNGULO que encierra el
// trazado (no del promedio de los puntos caminados: quien camina más
// lento por un lado deja más puntos ahí y el promedio se corre hacia
// ese lado, arruinando el puntaje sin que se note por qué).
// Se exporta aparte de resolveZoneFromGpsPolygons para poder mostrar
// estos mismos números en el diagnóstico de trazados del Mapa de
// Bodega — si el sistema elige "mal", ahí se ve exactamente qué patio
// puntuó cuánto y cuál trazado quedó corrido o agrandado.
export function scoreZonesFromGpsPolygons(lat, lng, polygonsByZoneKey) {
  const scores = [];
  for (const [zoneKey, puntos] of Object.entries(polygonsByZoneKey || {})) {
    if (!Array.isArray(puntos) || puntos.length < 3) continue;
    const lats = puntos.map((p) => p.lat);
    const lngs = puntos.map((p) => p.lng);
    const cLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const cLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
    // Radio = media diagonal del rectángulo del trazado — dentro del
    // patio el puntaje queda < 1, en el borde ~1, afuera crece.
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

// Posición del punto DENTRO de un patio ya resuelto: mapea dónde estás
// dentro del rectángulo del trazado caminado (en proporción 0..1, con
// el norte hacia arriba) al rectángulo del dibujo de ese patio en el
// plano. Es un mapeo local por patio — no depende de que el plano
// dibujado calce proporcionalmente con el predio completo, así que el
// punto queda siempre dentro del patio correcto y se mueve con la
// persona por dentro, aunque el layout dibujado esté "a ojo". El clamp
// deja el punto apenas adentro del borde cuando la lectura GPS cae un
// pelo fuera del trazado (ruido normal).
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

// Distancia entre dos coordenadas GPS en metros (fórmula de Haversine) —
// usada para no retransmitir la posición si la persona prácticamente no
// se movió desde el último envío.
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const s1 = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s1)));
}
