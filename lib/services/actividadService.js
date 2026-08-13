export const actividadService = {
  async getRanking(period = 'semana') {
    const res = await fetch(`/api/actividad/ranking?period=${encodeURIComponent(period)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el ranking de actividad');
    }
    return res.json();
  },
};
