export const validacionesService = {
  async getAll() {
    const res = await fetch('/api/validaciones');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener las reglas de validación');
    }
    return res.json();
  },
  async update(id, valor, activo) {
    const res = await fetch('/api/validaciones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, valor, activo })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al actualizar la regla de validación');
    }
    return res.json();
  },
  async create(rule) {
    const res = await fetch('/api/validaciones', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rule)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al crear la regla de validación');
    }
    return res.json();
  },
  async delete(id) {
    const res = await fetch(`/api/validaciones?id=${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al eliminar la regla de validación');
    }
    return res.json();
  }
};
