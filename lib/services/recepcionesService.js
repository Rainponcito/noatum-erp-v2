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
  // requestId va como Idempotency-Key: si el usuario reintenta "Guardar" tras
  // un timeout, el backend devuelve la recepción ya creada en vez de duplicarla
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
