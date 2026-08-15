import {
  computeStockMap,
  computeEstadoStock,
  parseISO,
  toISO,
  addDaysISO,
  diffDaysISO,
} from '@/lib/helpers';
import { STATUS_ORDER, STATUS_STYLES } from '@/lib/constants';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

// ---------------------------------------------------------------------
// Rango de fechas del selector de período
// ---------------------------------------------------------------------
export function getPeriodRange(period, todayStr, customFrom, customTo) {
  if (period === 'day') return { from: todayStr, to: todayStr };
  if (period === 'week') return { from: addDaysISO(todayStr, -6), to: todayStr };
  // El botón dice "Últimos 30 días" (ver DashboardFilterBar.jsx) — tiene
  // que ser una ventana móvil de 30 días, no "desde el 1 del mes
  // calendario": los primeros días de cualquier mes ese cálculo devolvía
  // un rango de 1-2 días, dejando el Dashboard con "sin datos" aunque
  // hubiera movimientos recientes fuera de esa ventana artificialmente
  // angosta.
  if (period === 'month') return { from: addDaysISO(todayStr, -29), to: todayStr };
  if (period === 'custom') {
    const from = customFrom || addDaysISO(todayStr, -29);
    const to = customTo || todayStr;
    return from <= to ? { from, to } : { from: to, to: from };
  }
  return { from: addDaysISO(todayStr, -29), to: todayStr };
}

// Rango inmediatamente anterior, de igual duración, para comparar variación.
export function getPreviousRange({ from, to }) {
  const spanDays = diffDaysISO(to, from) + 1;
  const prevTo = addDaysISO(from, -1);
  const prevFrom = addDaysISO(prevTo, -(spanDays - 1));
  return { from: prevFrom, to: prevTo };
}

export function inRange(fecha, from, to) {
  if (!fecha) return false;
  return fecha >= from && fecha <= to;
}

// ---------------------------------------------------------------------
// Filtros base: materiales, estados de preservación y movimientos
// ---------------------------------------------------------------------
export function filterItems(items, { proveedor, ubicacion } = {}) {
  return items.filter((it) => {
    if (proveedor && String(it.proveedor || '') !== proveedor) return false;
    if (ubicacion && String(it.ubicacion || '') !== ubicacion) return false;
    return true;
  });
}

export function filterStatuses(statuses, itemIdSet, estadoPreservacion) {
  return statuses.filter((s) => {
    if (!itemIdSet.has(s.item.id)) return false;
    if (estadoPreservacion && s.estado !== estadoPreservacion) return false;
    return true;
  });
}

export function filterMovimientos(movimientos, itemIdSet, { from, to, tipoMovimiento } = {}) {
  return movimientos.filter((m) => {
    if (!itemIdSet.has(m.itemId)) return false;
    if (from && to && !inRange(m.fecha, from, to)) return false;
    if (tipoMovimiento && m.tipo !== tipoMovimiento) return false;
    return true;
  });
}

export function sumCantidad(movs) {
  return movs.reduce((sum, m) => sum + Number(m.cantidad || 0), 0);
}

// ---------------------------------------------------------------------
// Comparación con período anterior (solo para métricas de flujo)
// ---------------------------------------------------------------------
export function computeDelta(current, previous) {
  if (previous === null || previous === undefined) return null;
  if (previous === 0) {
    if (current === 0) return { pct: 0, direction: 'flat' };
    return { pct: null, direction: 'up' };
  }
  const pct = ((current - previous) / previous) * 100;
  return { pct, direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
}

// ---------------------------------------------------------------------
// Series temporales (bucketing adaptativo día / semana / mes)
// ---------------------------------------------------------------------
function bucketKeyForDate(iso, granularity) {
  if (granularity === 'day') return iso;
  if (granularity === 'month') return iso.slice(0, 7);
  // week: clave = lunes de esa semana (ISO)
  const d = parseISO(iso);
  const dow = d.getUTCDay(); // 0=domingo..6=sábado
  const diffToMonday = (dow + 6) % 7;
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - diffToMonday);
  return toISO(monday);
}

function enumerateBuckets(from, to, granularity) {
  const keys = [];
  if (granularity === 'day') {
    let cur = from;
    let guard = 0;
    while (cur <= to && guard < 400) {
      keys.push(cur);
      cur = addDaysISO(cur, 1);
      guard++;
    }
  } else if (granularity === 'week') {
    let cur = bucketKeyForDate(from, 'week');
    const lastKey = bucketKeyForDate(to, 'week');
    let guard = 0;
    while (cur <= lastKey && guard < 260) {
      keys.push(cur);
      cur = addDaysISO(cur, 7);
      guard++;
    }
  } else {
    let [y, m] = from.slice(0, 7).split('-').map(Number);
    const [ey, em] = to.slice(0, 7).split('-').map(Number);
    let guard = 0;
    while ((y < ey || (y === ey && m <= em)) && guard < 240) {
      keys.push(`${y}-${String(m).padStart(2, '0')}`);
      m++;
      if (m > 12) { m = 1; y++; }
      guard++;
    }
  }
  return keys;
}

function labelForBucket(key, granularity) {
  if (granularity === 'month') {
    const [y, m] = key.split('-').map(Number);
    return `${MESES[m - 1]} ${String(y).slice(-2)}`;
  }
  const [, m, d] = key.split('-');
  return granularity === 'week' ? `Sem ${d}/${m}` : `${d}/${m}`;
}

// Recepciones vs Despachos, bucketing adaptativo según el largo del rango.
export function buildTrendSeries(movimientos, from, to) {
  const spanDays = Math.max(1, diffDaysISO(to, from) + 1);
  const granularity = spanDays <= 31 ? 'day' : spanDays <= 180 ? 'week' : 'month';
  const keys = enumerateBuckets(from, to, granularity);
  const map = new Map(keys.map((k) => [k, { key: k, label: labelForBucket(k, granularity), Entradas: 0, Salidas: 0 }]));

  for (const mv of movimientos) {
    if (!mv.fecha) continue;
    const key = bucketKeyForDate(mv.fecha, granularity);
    const bucket = map.get(key);
    if (!bucket) continue;
    if (mv.tipo === 'Entrada') bucket.Entradas += Number(mv.cantidad || 0);
    else if (mv.tipo === 'Salida') bucket.Salidas += Number(mv.cantidad || 0);
  }

  return { granularity, data: Array.from(map.values()) };
}

// Variación neta acumulada dentro del período visible (no es el saldo absoluto).
export function buildNetTrendSeries(trend) {
  let running = 0;
  return trend.data.map((b) => {
    running += b.Entradas - b.Salidas;
    return { label: b.label, Neto: running };
  });
}

// ---------------------------------------------------------------------
// Distribuciones para los paneles de la derecha
// ---------------------------------------------------------------------
export function buildStockByLocation(items, allMovimientos) {
  const stockMap = computeStockMap(allMovimientos);
  const map = new Map();
  for (const it of items) {
    const ubicacion = it.ubicacion || 'Sin ubicación';
    const stockInfo = stockMap.get(it.id) || { entradas: 0, salidas: 0, actual: 0 };
    const entry = map.get(ubicacion) || { ubicacion, stock: 0, items: 0 };
    entry.stock += stockInfo.actual;
    entry.items += 1;
    map.set(ubicacion, entry);
  }
  return Array.from(map.values()).sort((a, b) => b.stock - a.stock);
}

export function buildStatusDistribution(statuses) {
  const counts = {};
  for (const s of statuses) counts[s.estado] = (counts[s.estado] || 0) + 1;
  return STATUS_ORDER.filter((l) => l !== 'No aplica').map((label) => ({
    estado: label,
    cantidad: counts[label] || 0,
    fill: STATUS_STYLES[label].bar,
  }));
}

export function buildProviderDistribution(items, limit = 8) {
  const map = new Map();
  for (const it of items) {
    const proveedor = it.proveedor || 'Sin proveedor';
    map.set(proveedor, (map.get(proveedor) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([proveedor, cantidad]) => ({ proveedor, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad)
    .slice(0, limit);
}

export function buildTopMovers(items, movimientosPeriodo, limit = 8) {
  const map = new Map();
  for (const mv of movimientosPeriodo) {
    const entry = map.get(mv.itemId) || { itemId: mv.itemId, movimientos: 0, cantidad: 0 };
    entry.movimientos += 1;
    entry.cantidad += Number(mv.cantidad || 0);
    map.set(mv.itemId, entry);
  }
  const itemsById = new Map(items.map((it) => [it.id, it]));
  return Array.from(map.values())
    .map((e) => ({ ...e, item: itemsById.get(e.itemId) }))
    .filter((e) => e.item)
    .sort((a, b) => b.movimientos - a.movimientos)
    .slice(0, limit);
}

// ---------------------------------------------------------------------
// Alertas operativas
// ---------------------------------------------------------------------
export function buildAlerts({ statuses, itemsConStock, movimientosSinEvidencia, online, syncQueueLength }) {
  const alerts = [];

  const vencidas = statuses.filter((s) => s.estado === 'Atrasado').sort((a, b) => (a.dias ?? 0) - (b.dias ?? 0));
  if (vencidas.length) {
    alerts.push({ id: 'vencidas', severity: 'critical', label: 'Preservaciones vencidas', count: vencidas.length, items: vencidas.slice(0, 5) });
  }

  const proximas = statuses.filter((s) => s.estado === 'Próximo').sort((a, b) => (a.dias ?? 0) - (b.dias ?? 0));
  if (proximas.length) {
    alerts.push({ id: 'proximas', severity: 'warning', label: 'Preservaciones próximas a vencer', count: proximas.length, items: proximas.slice(0, 5) });
  }

  const criticos = itemsConStock.filter((s) => s.estadoStock === 'Crítico' || s.estadoStock === 'Sin stock');
  if (criticos.length) {
    alerts.push({ id: 'stock', severity: 'warning', label: 'Materiales con stock crítico o agotado', count: criticos.length, items: criticos.slice(0, 5) });
  }

  if (movimientosSinEvidencia.length) {
    alerts.push({ id: 'evidencia', severity: 'info', label: 'Movimientos recientes sin evidencia fotográfica', count: movimientosSinEvidencia.length, items: movimientosSinEvidencia.slice(0, 5) });
  }

  if (syncQueueLength > 0) {
    alerts.push({ id: 'sync', severity: 'warning', label: 'Registros pendientes de sincronización', count: syncQueueLength });
  }

  if (online === false) {
    alerts.push({ id: 'offline', severity: 'critical', label: 'Sin conexión — trabajando en modo offline', count: null });
  }

  return alerts;
}

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  borderRadius: '8px',
  border: '2px solid #334155',
  fontSize: '12px',
  fontWeight: 'bold',
  color: '#f8fafc',
};
