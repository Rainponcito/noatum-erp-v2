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
  // id en borrado, para el spinner del modal y bloquear doble clic
  const [deletingId, setDeletingId] = useState(null);
  // si el borrado falla por historial asociado (protocolos), modal propio en vez
  // de toast — el mensaje hay que leerlo con calma, no en 4 segundos
  const [blockedDelete, setBlockedDelete] = useState(null);
  const clearBlockedDelete = useCallback(() => setBlockedDelete(null), []);

  // silent: lo usa la importación masiva desde Excel para no spamear un toast por fila
  const editItem = useCallback(async (id, data, { silent = false } = {}) => {
    // offline: encola el PUT y aplica optimista (igual que Recepción/Despacho/
    // Preservación). El id ya es real, no hay que reconciliar nada al sincronizar.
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
      // conexión inestable estando "online": encola igual, no perder la edición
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

  // bote de pintura: PATCH en lote a items.paintColor, aplica optimista local
  const paintItems = useCallback(async (ids, color) => {
    if (!ids?.length) return;
    try {
      await materialesService.paint(ids, color);
      setItems(prev => prev.map(item => ids.includes(item.id) ? { ...item, paintColor: color } : item));
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [setItems, showToast]);

  // la confirmación ya se resolvió antes (modal dedicado, no window.confirm)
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
