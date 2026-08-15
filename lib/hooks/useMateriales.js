import { useCallback, useState } from 'react';
import { materialesService } from '@/lib/services/materialesService';

export function useMateriales({
  setItems,
  setMovimientos,
  setEjecuciones,
  setSaving,
  setStorageWarning,
  showToast,
  handleOfflineSave
}) {
  // Id del material que se está eliminando ahora mismo — lo consume el
  // modal de confirmación para mostrar el spinner y bloquear el doble
  // clic mientras la request está en vuelo (nunca hay más de una a la
  // vez, el modal se cierra recién cuando esto vuelve a null).
  const [deletingId, setDeletingId] = useState(null);
  // Cuando el borrado falla porque el material tiene historial asociado
  // (protocolos de preservación), se muestra un modal de error propio en
  // vez de un toast que desaparece solo — el usuario necesita leer la
  // explicación con calma, no perderla en 4 segundos.
  const [blockedDelete, setBlockedDelete] = useState(null);
  const clearBlockedDelete = useCallback(() => setBlockedDelete(null), []);

  // `silent` lo usa la importación masiva desde Excel (ver ItemsView →
  // handleImportExcel): al tocar decenas de filas de una sola vez, un
  // toast de éxito por fila sería spam — ese flujo prefiere un único
  // resumen al final, así que se lo pide explícitamente en vez de que
  // cada llamada individual grite su propio resultado.
  const editItem = useCallback(async (id, data, { silent = false } = {}) => {
    // Sin conexión: se encola el PUT y se aplica optimistamente en local
    // (mismo patrón que Recepción/Despacho/Preservación, ver
    // useOfflineSync.js) — un material ya existe con id real, así que acá
    // no hace falta reconciliar ningún id temporal cuando sincronice.
    if (!navigator.onLine) {
      handleOfflineSave?.('item_edit', { id, data });
      if (!silent) showToast('Guardado pendiente de sincronización (Modo Offline)', 'warning');
      return true;
    }
    setSaving(true);
    try {
      await materialesService.update(id, data);
      setItems(prev => prev.map(item => item.id === id ? { ...item, ...data } : item));
      if (!silent) showToast("¡Material actualizado con éxito!");
      return true;
    } catch (err) {
      // Falla de red estando "online" (conexión inestable) — igual se
      // encola en vez de perder la edición.
      if (err instanceof TypeError) {
        handleOfflineSave?.('item_edit', { id, data });
        if (!silent) showToast('Sin respuesta del servidor: guardado pendiente de sincronización.', 'warning');
        return true;
      }
      setStorageWarning(true);
      if (!silent) showToast(err.message, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [setItems, setSaving, setStorageWarning, showToast, handleOfflineSave]);

  // Bote de pintura: antes era puramente local (useState en cada vista,
  // se perdía al recargar y no lo veían otros dispositivos). Ahora se
  // guarda en la base (columna items.paintColor) — un solo PATCH en lote
  // para todos los ids seleccionados, con el mismo patrón optimista que
  // editItem (se aplica local al toque, no se espera a Realtime en ESTE
  // dispositivo; los demás lo reciben por el canal ya existente de items).
  const paintItems = useCallback(async (ids, color) => {
    if (!ids?.length) return;
    try {
      await materialesService.paint(ids, color);
      setItems(prev => prev.map(item => ids.includes(item.id) ? { ...item, paintColor: color } : item));
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [setItems, showToast]);

  // Confirmación ya se resuelve en el componente que llama a esto (un
  // modal dedicado, no window.confirm) — esta función solo ejecuta el
  // borrado en sí, y siempre informa el resultado real (éxito o motivo
  // del bloqueo) en vez de fallar en silencio.
  const deleteItem = useCallback(async (id, { force = false } = {}) => {
    setDeletingId(id);
    setSaving(true);
    try {
      await materialesService.delete(id, { force });
      setItems(prev => prev.filter(item => item.id !== id));
      setMovimientos(prev => prev.filter(m => m.itemId !== id));
      setEjecuciones(prev => prev.filter(e => e.itemId !== id));
      showToast(force ? "Material y su(s) protocolo(s) de preservación fueron eliminados." : "Material eliminado correctamente.");
      return true;
    } catch (err) {
      if (err.code === 'HAS_PROTOCOLOS') {
        setBlockedDelete({ message: err.message, itemId: id });
      } else {
        showToast(err.message, 'error');
      }
      return false;
    } finally {
      setSaving(false);
      setDeletingId(null);
    }
  }, [setItems, setMovimientos, setEjecuciones, setSaving, showToast]);

  const deleteItemsBulk = useCallback(async (ids) => {
    setSaving(true);
    try {
      const res = await fetch('/api/items', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Error al eliminar los materiales');
      }
      const result = await res.json();
      
      const deletedIds = (result.deleted || []).map(d => d.id);
      if (deletedIds.length > 0) {
        setItems(prev => prev.filter(item => !deletedIds.includes(item.id)));
        setMovimientos(prev => prev.filter(m => !deletedIds.includes(m.itemId)));
        setEjecuciones(prev => prev.filter(e => !deletedIds.includes(e.itemId)));
      }

      // Detalle de resultados para el Toast
      const deletedCodes = (result.deleted || []).map(d => d.code);
      const omittedDetails = (result.omitted || []).map(o => `${o.code} (${o.reason})`);
      const errorDetails = (result.errors || []).map(e => `${e.code || e.id} (${e.reason})`);

      let summary = [];
      if (deletedCodes.length > 0) summary.push(`Eliminados: [${deletedCodes.join(', ')}]`);
      if (omittedDetails.length > 0) summary.push(`Omitidos: [${omittedDetails.join(', ')}]`);
      if (errorDetails.length > 0) summary.push(`Errores: [${errorDetails.join(', ')}]`);

      showToast(summary.join(' | ') || "Proceso de eliminación masiva terminado.");
      return result;
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }, [setItems, setMovimientos, setEjecuciones, setSaving, showToast]);

  return { editItem, paintItems, deleteItem, deleteItemsBulk, deletingId, blockedDelete, clearBlockedDelete };
}
