export const recepcionesService = {
  async listar({ query } = {}) {
    const params = new URLSearchParams();
    if (query) params.set('query', query);
    const qs = params.toString();
    const res = await fetch(`/api/recepciones${qs ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener las recepciones');
    }
    return res.json();
  },
  async obtener(id) {
    const res = await fetch(`/api/recepciones/${id}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener la recepción');
    }
    return res.json();
  },
  // `requestId` identifica ESTE intento de guardado (estable entre
  // reintentos de la misma recepción, ej. si el usuario vuelve a apretar
  // "Guardar" después de un timeout de red) — el backend lo usa para
  // devolver la recepción ya creada en vez de duplicarla (ver
  // supabase/migrations/2026_recepciones_crear_recepcion_consolidado.sql).
  async crear(payload, requestId) {
    const headers = { 'Content-Type': 'application/json' };
    if (requestId) headers['Idempotency-Key'] = requestId;
    const res = await fetch('/api/recepciones', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al registrar la recepción');
    }
    return res.json();
  }
};
