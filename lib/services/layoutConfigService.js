export const layoutConfigService = {
  async get() {
    const res = await fetch('/api/layout-config');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el orden de la interfaz');
    }
    return res.json();
  },
  async save(payload) {
    const res = await fetch('/api/layout-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al guardar el orden de la interfaz');
    }
    return res.json();
  },
};
