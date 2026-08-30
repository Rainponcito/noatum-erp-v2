async function parseErr(res, fallback) {
  const err = await res.json().catch(() => ({}));
  return new Error(err.error || fallback);
}

export const mapaBodegaService = {
  async relocateItems(ids, nuevaUbicacion, observaciones) {
    const res = await fetch('/api/cambios-ubicacion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, nuevaUbicacion, observaciones }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo cambiar la ubicación');
    return res.json();
  },
  async getHistorial({ itemId, zona } = {}) {
    const params = new URLSearchParams();
    if (itemId) params.set('itemId', itemId);
    if (zona) params.set('zona', zona);
    const qs = params.toString();
    const res = await fetch(`/api/cambios-ubicacion${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw await parseErr(res, 'No se pudo obtener el historial de ubicaciones');
    return res.json();
  },
  async getReferenciasGps() {
    const res = await fetch('/api/bodega-gps-referencias');
    if (!res.ok) throw await parseErr(res, 'No se pudieron obtener los puntos de calibración GPS');
    return res.json();
  },
  async marcarReferenciaGps(id, { lat, lng, accuracy }) {
    const res = await fetch('/api/bodega-gps-referencias', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, lat, lng, accuracy }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo guardar la calibración');
    return res.json();
  },
  async crearReferenciaGps({ label, map_x, map_y, lat, lng, accuracy }) {
    const res = await fetch('/api/bodega-gps-referencias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label, map_x, map_y, lat, lng, accuracy }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo agregar el punto de referencia');
    return res.json();
  },
  async eliminarReferenciaGps(id) {
    const res = await fetch(`/api/bodega-gps-referencias?id=${id}`, { method: 'DELETE' });
    if (!res.ok) throw await parseErr(res, 'No se pudo eliminar el punto de referencia');
    return res.json();
  },
  async getZonaPoligonos() {
    const res = await fetch('/api/bodega-zona-poligonos');
    if (!res.ok) throw await parseErr(res, 'No se pudieron obtener los patios trazados');
    return res.json();
  },
  async guardarZonaPoligono(zoneKey, puntos) {
    const res = await fetch('/api/bodega-zona-poligonos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoneKey, puntos }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo guardar el patio trazado');
    return res.json();
  },
  async eliminarZonaPoligono(zoneKey) {
    const res = await fetch(`/api/bodega-zona-poligonos?zoneKey=${encodeURIComponent(zoneKey)}`, { method: 'DELETE' });
    if (!res.ok) throw await parseErr(res, 'No se pudo borrar el patio trazado');
    return res.json();
  },
  async getZonas() {
    const res = await fetch('/api/bodega-zonas');
    if (!res.ok) throw await parseErr(res, 'No se pudieron obtener los patios del mapa');
    return res.json();
  },
  async crearZona({ zoneKey, label, descripcion, group, kind, points, racks, parentZoneKey }) {
    const res = await fetch('/api/bodega-zonas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoneKey, label, descripcion, group, kind, points, racks, parentZoneKey }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo crear el patio');
    return res.json();
  },
  async guardarFormaZona(zoneKey, points) {
    const res = await fetch('/api/bodega-zonas', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoneKey, points }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo guardar la forma del patio');
    return res.json();
  },
  // racks=null vuelve a la grilla automática por forma (bestGrid). se manda
  // "racks" siempre (incluso null) para que el backend sepa que se tocó a
  // propósito y no lo confunda con "no vino en el body"
  async actualizarCeldas(zoneKey, racks) {
    const res = await fetch('/api/bodega-zonas', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoneKey, racks }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo guardar la cantidad de celdas');
    return res.json();
  },
  async renombrarZona(zoneKey, { newKey, label }) {
    const res = await fetch('/api/bodega-zonas', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoneKey, newKey, label }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo renombrar el patio');
    return res.json();
  },
  async restablecerZona(zoneKey) {
    const res = await fetch('/api/bodega-zonas', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoneKey, resetToDefault: true }),
    });
    if (!res.ok) throw await parseErr(res, 'No se pudo restablecer el patio');
    return res.json();
  },
  async eliminarZona(zoneKey) {
    const res = await fetch(`/api/bodega-zonas?zoneKey=${encodeURIComponent(zoneKey)}`, { method: 'DELETE' });
    if (!res.ok) throw await parseErr(res, 'No se pudo borrar el patio');
    return res.json();
  },
};
