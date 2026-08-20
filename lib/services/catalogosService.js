import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export const catalogosService = {
  // getAll() corre en el arranque de la app (ver useAppData.js) — con
  // timeout para que una red lenta no deje la pantalla de carga pegada.
  async getAll() {
    const res = await fetchWithTimeout('/api/catalogos');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener los catálogos');
    }
    return res.json();
  },
  async add(categoria, valor, codigo) {
    const res = await fetch(`/api/catalogos/${categoria}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ valor, codigo })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al agregar elemento al catálogo');
    }
    return res.json();
  },
  async delete(categoria, valor) {
    const res = await fetch(`/api/catalogos/${categoria}?valor=${encodeURIComponent(valor)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al eliminar elemento del catálogo');
    }
    return res.json();
  }
};
