import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export const movimientosService = {
  // getAll() corre en el arranque de la app (ver useAppData.js) — con
  // timeout para que una red lenta no deje la pantalla de carga pegada.
  async getAll() {
    const res = await fetchWithTimeout('/api/movimientos');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener los movimientos');
    }
    return res.json();
  },
  async create(payload) {
    const res = await fetch('/api/movimientos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al registrar el movimiento');
    }
    return res.json();
  },
  async update(id, data) {
    const res = await fetch(`/api/movimientos/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al actualizar el movimiento');
    }
    return res.json();
  },
  async delete(id) {
    const res = await fetch(`/api/movimientos/${id}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al eliminar el movimiento');
    }
    return res.json();
  },
  async paint(ids, color) {
    const res = await fetch('/api/movimientos/paint', {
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
  async bulkCreateDespachos(rows) {
    const res = await fetch('/api/movimientos/bulk-despacho', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al importar los despachos');
    }
    return res.json();
  }
};
