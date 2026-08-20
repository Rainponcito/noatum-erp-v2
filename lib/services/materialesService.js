import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export const materialesService = {
  // getAll() corre en el arranque de la app (ver useAppData.js) — con
  // timeout para que una red lenta no deje la pantalla de carga pegada.
  async getAll() {
    const res = await fetchWithTimeout('/api/items');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener los materiales');
    }
    return res.json();
  },
  async create(payload) {
    const res = await fetch('/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al registrar el material');
    }
    return res.json();
  },
  async update(id, data) {
    const res = await fetch(`/api/items/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al actualizar el material');
    }
    return res.json();
  },
  async paint(ids, color) {
    const res = await fetch('/api/items/paint', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, color })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'No se pudo actualizar el color');
    }
    return res.json();
  },
  async ajustarStock(id, nuevoStock, motivo) {
    const res = await fetch(`/api/items/${id}/ajustar-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nuevoStock, motivo })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'No se pudo ajustar el stock');
    }
    return res.json();
  },
  async delete(id, { force = false } = {}) {
    const res = await fetch(`/api/items/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const e = new Error(err.error || 'Error al eliminar el material');
      e.code = err.code;
      throw e;
    }
    return res.json();
  }
};
