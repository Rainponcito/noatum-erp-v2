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
      // Chequea si ya existe antes de agregar (igual que arriba con
      // items): con Realtime sincronizando `movimientos` en paralelo (ver
      // useRealtimeSync.js), el evento INSERT de este mismo movimiento
      // puede llegar por Postgres Changes antes de que se resuelva este
      // POST — sin este chequeo quedaba duplicado en el arreglo, y como
      // el stock se calcula sumando movimientos (computeStock), un
      // despacho de 1 unidad terminaba descontando 2.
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
      // Solo un corte de red real (fetch ni siquiera llegó a responder,
      // TypeError) amerita encolar para reintentar después — un error de
      // validación del servidor (stock insuficiente, rol sin permiso,
      // etc.) es un Error normal con mensaje, y encolarlo igual lo
      // reintentaría para siempre fallando siempre de la misma forma,
      // además de ocultarle al usuario el motivo real (mismo criterio ya
      // usado en useMateriales.js). Se relanza para que el modal que
      // llama a esto no se cierre como si hubiese salido bien.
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
    // El tipo se fija ACÁ (no en el spread de más abajo) para que el
    // payload offline encolado también lo traiga — antes solo se le
    // agregaba `tipo: 'Salida'` en el envío online; el que se guardaba
    // sin conexión (handleOfflineSave) quedaba sin tipo, y al sincronizar
    // el servidor lo trataba como Entrada: se saltaba la validación de
    // stock/FMR/picking ticket de una Salida y el detalle se mostraba
    // como "Recepción" en vez de "Despacho".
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

  // Bote de pintura de Recepciones/Despachos/Movimientos — mismo criterio
  // que paintItems en useMateriales.js (ver ese comentario).
  const paintMovimientos = useCallback(async (ids, color) => {
    if (!ids?.length) return;
    try {
      await movimientosService.paint(ids, color);
      setMovimientos(prev => prev.map(m => ids.includes(m.id) ? { ...m, paintColor: color } : m));
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [setMovimientos, showToast]);

  // Confirmación ya resuelta en el componente que llama a esto (modal
  // propio, no window.confirm) — acá solo se ejecuta el borrado.
  const deleteMovimiento = useCallback(async (id) => {
    setSaving(true);
    try {
      const res = await movimientosService.delete(id);
      setMovimientos(prev => prev.filter(m => m.id !== id));
      // Si era la única Entrada del material (sin más movimientos que lo
      // justifiquen), el servidor ya borró el material también — se
      // refleja al toque en Materiales, sin esperar a Realtime.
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

  // "Ajustar stock" a pedido de un usuario: nunca pisa el stock
  // directamente (no existe una columna así — se calcula sumando
  // movimientos, ver computeStock en lib/helpers.js), crea un movimiento
  // normal de Entrada o Salida por la diferencia. Apenas ese movimiento
  // entra al estado local, el stock/egreso/stock inicial de ese
  // material se recalculan solos en el próximo render — no hace falta
  // ningún paso extra acá.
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
