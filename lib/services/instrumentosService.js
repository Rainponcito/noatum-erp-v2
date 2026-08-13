// Catálogo maestro de instrumentos de medición (ver migración
// 2026_catalogo_maestro_preservacion.sql). Fuente de verdad única para
// marca/modelo/serie/certificado/calibración — el Protocolo Digital
// selecciona de acá en vez de escribirlo a mano en cada protocolo.
export const instrumentosService = {
  async getAll({ includeInactive = false } = {}) {
    const res = await fetch(`/api/instrumentos${includeInactive ? '?includeInactive=true' : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener los instrumentos');
    }
    const data = await res.json();
    return data.instrumentos;
  },
  async create(instrumento) {
    const res = await fetch('/api/instrumentos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(instrumento)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al crear el instrumento');
    return data.instrumento;
  },
  async update(id, changes) {
    const res = await fetch(`/api/instrumentos/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al actualizar el instrumento');
    return data.instrumento;
  },
  async deactivate(id) {
    const res = await fetch(`/api/instrumentos/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al dar de baja el instrumento');
    return data;
  }
};
