export const actividadService = {
  async getRanking(period = 'semana') {
    const res = await fetch(`/api/actividad/ranking?period=${encodeURIComponent(period)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el ranking de actividad');
    }
    return res.json();
  },
  async getHistoricoMensual() {
    const res = await fetch('/api/actividad/historico-mensual');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el histórico mensual');
    }
    return res.json();
  },
  async getCamiones() {
    const res = await fetch('/api/actividad/camiones');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener los camiones recepcionados');
    }
    return res.json();
  },
  async getTurnoActual() {
    const res = await fetch('/api/actividad/turno-actual');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el turno actual');
    }
    return res.json();
  },
  async getHistorial(dias = 14) {
    const res = await fetch(`/api/actividad/historial?dias=${encodeURIComponent(dias)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el historial de actividad');
    }
    return res.json();
  },
  async deleteReubicacion(id) {
    const res = await fetch(`/api/cambios-ubicacion/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al eliminar la reubicación');
    }
    return res.json();
  },
  async deshacerChequeo(guiaId) {
    const res = await fetch(`/api/guias-despacho/${guiaId}/deshacer-chequeo`, { method: 'POST' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al deshacer el chequeo');
    }
    return res.json();
  },
  async deleteCargaDescarga(id) {
    const res = await fetch(`/api/carga-descarga/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al eliminar el registro');
    }
    return res.json();
  },
};
