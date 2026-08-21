import { useCallback } from 'react';
import { movimientosService } from '@/lib/services/movimientosService';
import { materialesService } from '@/lib/services/materialesService';

export function useMovimientos({
  setMovimientos,
  setSaving,
  refreshData,
  handleOfflineSave,
  showToast,
  items,
  setItems
}) {
  const addRecepcion = useCallback(async ({ mode, existingId, form, photos, fecha, requierePreservacion }) => {
    const payload = { mode, existingId, form, photos, fecha, requierePreservacion };
    if (!navigator.onLine) {
      handleOfflineSave('recepcion', payload);
      showToast("Guardado pendiente de sincronización (Modo Offline)", 'warning');
      return;
    }
    setSaving(true);
    try {
      const result = await materialesService.create(payload);
      
      // Actualizar estado local inmediatamente
      if (result.item) {
        setItems(prev => {
          const exists = prev.some(it => it.id === result.item.id);
          if (exists) {
            return prev.map(it => it.id === result.item.id ? result.item : it);
          } else {
            return [result.item, ...prev];
          }
        });
      }
      // ojo: Realtime puede meter el mismo INSERT antes de que este POST resuelva,
      // sin este chequeo queda duplicado y computeStock descuenta doble
      if (result.movimiento) {
        setMovimientos(prev => {
          const exists = prev.some(m => m.id === result.movimiento.id);
          if (exists) return prev.map(m => (m.id === result.movimiento.id ? result.movimiento : m));
          return [result.movimiento, ...prev];
        });
      }

      const code = result.item?.codigoNoatum || '';
      const cant = form.cantidad || 0;
      const usuario = form.responsable || '—';

      showToast(`Recepción registrada correctamente\nCódigo Noatum: ${code}\nCantidad: ${cant}\nUsuario: ${usuario}\nFecha: ${fecha}`);
    } catch (err) {
      // solo corte de red real (TypeError) encola; un error de validación del
      // servidor se relanza para que el modal no se cierre como si hubiera salido bien
      if (err instanceof TypeError) {
        handleOfflineSave('recepcion', payload);
        showToast("Sin respuesta del servidor: guardado pendiente de sincronización.", 'warning');
      } else {
        showToast(err.message, 'error');
        throw err;
      }
    } finally {
      setSaving(false);
    }
  }, [handleOfflineSave, setSaving, showToast, setItems, setMovimientos]);

  const addDespacho = useCallback(async (form) => {
    // tipo se fija acá para que el payload offline también lo lleve —
    // si no, el servidor lo trata como Entrada al sincronizar
    const payload = { ...form, tipo: 'Salida' };
    if (!navigator.onLine) {
      handleOfflineSave('despacho', payload);
      showToast("Guardado pendiente de sincronización (Modo Offline)", 'warning');
      return;
    }
    setSaving(true);
    try {
      const result = await movimientosService.create(payload);

      // Mismo chequeo de existencia que en addRecepcion — ver comentario ahí.
      if (result.movimiento) {
        setMovimientos(prev => {
          const exists = prev.some(m => m.id === result.movimiento.id);
          if (exists) return prev.map(m => (m.id === result.movimiento.id ? result.movimiento : m));
          return [result.movimiento, ...prev];
        });
      }

      const item = items.find(it => it.id === form.itemId);
      const code = item?.codigoNoatum || 'Desconocido';
      const cant = form.cantidad || 0;
      const usuario = form.responsable || '—';

      showToast(`Despacho registrado correctamente\nCódigo Noatum: ${code}\nCantidad: ${cant}\nUsuario: ${usuario}\nFecha: ${form.fecha}`);
    } catch (err) {
      if (err instanceof TypeError) {
        handleOfflineSave('despacho', payload);
        showToast("Sin respuesta del servidor: guardado pendiente de sincronización.", 'warning');
      } else {
        showToast(err.message, 'error');
        throw err;
      }
    } finally {
      setSaving(false);
    }
  }, [handleOfflineSave, setSaving, showToast, items, setMovimientos]);

  const editMovimiento = useCallback(async (id, data) => {
    setSaving(true);
    try {
      await movimientosService.update(id, data);
      setMovimientos(prev => prev.map(m => m.id === id ? { ...m, ...data } : m));
      showToast("¡Movimiento actualizado con éxito!");
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }, [setMovimientos, setSaving, showToast]);

  // igual que paintItems en useMateriales.js
  const paintMovimientos = useCallback(async (ids, color) => {
    if (!ids?.length) return;
    try {
      await movimientosService.paint(ids, color);
      setMovimientos(prev => prev.map(m => ids.includes(m.id) ? { ...m, paintColor: color } : m));
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [setMovimientos, showToast]);

  const deleteMovimiento = useCallback(async (id) => {
    setSaving(true);
    try {
      const res = await movimientosService.delete(id);
      setMovimientos(prev => prev.filter(m => m.id !== id));
      // si era la única Entrada, el servidor ya borró el material también
      if (res?.itemTambienEliminado && res.itemId) {
        setItems(prev => prev.filter(item => item.id !== res.itemId));
      }
      showToast(res?.itemTambienEliminado ? "Movimiento eliminado — el material también se eliminó al quedar sin movimientos." : "¡Movimiento eliminado correctamente!");
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [setMovimientos, setItems, setSaving, showToast]);

  // no pisa el stock directo (no hay columna, se calcula con computeStock),
  // crea un movimiento normal por la diferencia
  const ajustarStock = useCallback(async (itemId, nuevoStock, motivo) => {
    setSaving(true);
    try {
      const result = await materialesService.ajustarStock(itemId, nuevoStock, motivo);
      if (result.movimiento) {
        setMovimientos(prev => {
          const exists = prev.some(m => m.id === result.movimiento.id);
          if (exists) return prev.map(m => (m.id === result.movimiento.id ? result.movimiento : m));
          return [result.movimiento, ...prev];
        });
      }
      showToast(result.sinCambios ? 'El stock ya era ese — no se creó ningún movimiento.' : '¡Stock ajustado correctamente!');
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [setMovimientos, setSaving, showToast]);

  return { addRecepcion, addDespacho, editMovimiento, paintMovimientos, deleteMovimiento, ajustarStock };
}
