import { useCallback } from 'react';
import { preservacionService } from '@/lib/services/preservacionService';
import { displayNoatumCode, diasDeFrecuencia } from '@/lib/helpers';

export function usePreservacion({
  setSaving,
  refreshData,
  handleOfflineSave,
  showToast,
  setStorageWarning,
  items,
  setEjecuciones
}) {
  const addEjecucion = useCallback(async (data) => {
    if (!navigator.onLine) {
      handleOfflineSave('ejecucion', data);
      showToast("Guardado pendiente de sincronización (Modo Offline)", 'warning');
      return;
    }
    setSaving(true);
    try {
      const result = await preservacionService.create(data);
      // mismo chequeo que en useMovimientos.js, evita duplicar con la carrera de Realtime
      if (result.ejecucion) {
        setEjecuciones(prev => {
          const exists = prev.some(e => e.id === result.ejecucion.id);
          if (exists) return prev.map(e => (e.id === result.ejecucion.id ? result.ejecucion : e));
          return [result.ejecucion, ...prev];
        });
      }
      
      const item = items.find(it => it.id === data.itemId);
      const code = item ? displayNoatumCode(item) : '—';
      const protocols = (data.actividades || []).join(', ') || 'Sin protocolos';

      // ojo: frecuencia guarda un nombre ('MENSUAL'...), no un número — parseInt da NaN
      const freqDays = diasDeFrecuencia(item?.frecuencia);
      let proximaFecha = 'No aplica';
      if (freqDays > 0) {
        const d = new Date(data.fecha + 'T12:00:00');
        d.setDate(d.getDate() + freqDays);
        proximaFecha = d.toISOString().slice(0, 10);
      }

      showToast(`Preservación registrada correctamente\nCódigo Noatum: ${code}\nProtocolos: ${protocols}\nUsuario: ${data.usuario || '—'}\nFecha: ${data.fecha}\nPróxima fecha: ${proximaFecha}`);
    } catch (err) {
      if (err instanceof TypeError) {
        handleOfflineSave('ejecucion', data);
        showToast("Sin respuesta del servidor: guardado pendiente de sincronización.", 'warning');
      } else {
        showToast(err.message, 'error');
        throw err;
      }
    } finally {
      setSaving(false);
    }
  }, [handleOfflineSave, setSaving, showToast, items, setEjecuciones]);

  const linkEjecucion = useCallback(async (ejecucionId, itemId) => {
    setSaving(true);
    try {
      await preservacionService.link(ejecucionId, itemId);
      setEjecuciones(prev => prev.map(e => e.id === ejecucionId ? { ...e, itemId } : e));
      showToast("¡Chequeo vinculado al material!");
    } catch (err) {
      setStorageWarning(true);
    } finally {
      setSaving(false);
    }
  }, [setEjecuciones, setSaving, setStorageWarning, showToast]);

  return { addEjecucion, linkEjecucion };
}
