import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export const preservacionService = {
  // getAll() corre en el arranque de la app (ver useAppData.js) — con
  // timeout para que una red lenta no deje la pantalla de carga pegada.
  async getAll() {
    const res = await fetchWithTimeout('/api/ejecuciones');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener las ejecuciones');
    }
    return res.json();
  },
  async create(payload) {
    const res = await fetch('/api/ejecuciones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al registrar la ejecución de preservación');
    }
    return res.json();
  },
  async link(id, itemId) {
    const res = await fetch(`/api/ejecuciones/${id}/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al vincular el chequeo');
    }
    return res.json();
  }
};
