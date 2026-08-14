export const cargaDescargaService = {
  async getHoy() {
    const res = await fetch('/api/carga-descarga');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el resumen de carga/descarga');
    }
    return res.json();
  },
  async registrar(tipo) {
    const res = await fetch('/api/carga-descarga', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al registrar la carga/descarga');
    }
    return res.json();
  },
};
