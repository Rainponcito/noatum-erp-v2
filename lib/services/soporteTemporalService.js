async function post(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'No se pudo completar la acción');
  }
  return res.json();
}

export const soporteTemporalService = {
  solicitar(motivo) {
    return post('/api/soporte-temporal/solicitar', { motivo });
  },
  otorgar(username, minutos) {
    return post('/api/soporte-temporal/otorgar', { username, minutos });
  },
  rechazar(id) {
    return post('/api/soporte-temporal/rechazar', { id });
  },
  revocar(id) {
    return post('/api/soporte-temporal/revocar', { id });
  },
  async listar() {
    const res = await fetch('/api/soporte-temporal');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'No se pudo cargar los accesos temporales');
    }
    return res.json();
  },
};
