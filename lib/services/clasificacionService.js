export const clasificacionService = {
  async clasificar(itemId, estado, observacion) {
    const res = await fetch(`/api/items/${itemId}/clasificacion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado, observacion }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al clasificar el material');
    }
    return res.json();
  },
  async historial(itemId) {
    const res = await fetch(`/api/items/${itemId}/clasificacion`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el historial de clasificación');
    }
    return res.json();
  },
};
