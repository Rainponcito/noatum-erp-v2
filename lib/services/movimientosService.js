import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export const movimientosService = {
  // timeout acá porque esto se llama al bootear la app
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
