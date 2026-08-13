import { useCallback, useEffect, useRef } from 'react';
import { nextCodigoNoatum } from '@/lib/helpers';

export function useOfflineSync({
  items, setItems,
  movimientos, setMovimientos,
  ejecuciones, setEjecuciones,
  syncQueue, setSyncQueue,
  online,
  setSaving,
  refreshData,
  showToast
}) {
  // Evita que dos corridas de processQueue se pisen: el efecto depende
  // de `syncQueue`, así que si la cola cambia (ej. se encola una tarea
  // nueva) MIENTRAS una corrida anterior todavía tiene un POST en
  // vuelo, sin este guard se dispara una segunda corrida que toma su
  // propia foto de `syncQueue` — foto que todavía incluye la tarea que
  // la primera corrida está terminando de enviar — y la reenvía.
  const processingRef = useRef(false);

  const handleOfflineSave = useCallback((type, payload) => {
    const tempId = 'temp_' + Math.random().toString(36).substr(2, 9);
    
    if (type === 'recepcion') {
      const { mode, existingId, form, photos, fecha } = payload;
      const tempItemId = mode === 'new' ? nextCodigoNoatum(items) : existingId;
      if (mode === 'new') {
        const newItem = {
          id: tempItemId,
          descripcion: form.descripcion,
          proveedor: form.proveedor,
          tag: form.tag,
          itemCode: form.itemCode,
          unidad: form.unidad,
          ubicacion: form.ubicacion,
          custodia: form.custodia,
          estado: 'Activo',
          tipoResguardo: form.tipoResguardo,
          frecuencia: form.tipoResguardo ? form.frecuencia : '',
          observaciones: form.observaciones,
          fotoCount: photos ? photos.length : 0
        };
        setItems(prev => [...prev, newItem]);
      }
      const newMov = {
        id: 'MV_temp_' + tempId,
        itemId: tempItemId,
        fecha,
        hora: '00:00:00',
        fechaHora: `${fecha} 00:00:00`,
        tipo: 'Entrada',
        cantidad: Number(form.cantidad),
        usuario: form.responsable,
        detalle: `Recepción (Offline) · Guía ${form.guia || '—'}`,
        guia: form.guia,
        ordenCompra: form.ordenCompra,
        fmr: '',
        pickingTicket: '',
        fotoCount: photos ? photos.length : 0
      };
      setMovimientos(prev => [...prev, newMov]);
    } else if (type === 'despacho') {
      const { itemId, fecha, cantidad, responsable, fmr, pickingTicket, photos } = payload;
      const newMov = {
        id: 'MV_temp_' + tempId,
        itemId,
        fecha,
        hora: '00:00:00',
        fechaHora: `${fecha} 00:00:00`,
        tipo: 'Salida',
        cantidad: Number(cantidad),
        usuario: responsable,
        detalle: `Despacho (Offline) · FMR ${fmr || '—'}`,
        guia: '',
        ordenCompra: '',
        fmr,
        pickingTicket,
        fotoCount: photos ? photos.length : 0
      };
      setMovimientos(prev => [...prev, newMov]);
    } else if (type === 'ejecucion') {
      const { itemId, fecha, actividades, turno, estadoCheck, observaciones, photos } = payload;
      const newEj = {
        id: 'EJ_temp_' + tempId,
        itemId,
        descripcionOriginal: '',
        tagOriginal: '',
        fecha,
        protocolo: null,
        actividades,
        turno,
        estadoCheck,
        observaciones,
        vinculo: 'Confirmado',
        hint: '',
        fotoCount: photos ? photos.length : 0
      };
      setEjecuciones(prev => [...prev, newEj]);
    } else if (type === 'item_edit') {
      // A diferencia de recepcion/despacho/ejecucion, acá no hay un id
      // temporal que reconciliar: el material ya existe con su id real,
      // solo se encola el PUT y se aplica optimistamente en local.
      const { id, data } = payload;
      setItems(prev => prev.map((item) => (item.id === id ? { ...item, ...data } : item)));
    }
    // 'foto' no actualiza estado optimista acá: EvidenceManager ya
    // muestra su propia miniatura pendiente en memoria/localStorage
    // mientras espera este envío (ver components/business/EvidenceManager.jsx).

    setSyncQueue(prev => {
      const newQueue = [...prev, { type, tempId, payload }];
      localStorage.setItem('noatum_sync_queue', JSON.stringify(newQueue));
      return newQueue;
    });
  }, [items, setItems, setMovimientos, setEjecuciones, setSyncQueue]);

  useEffect(() => {
    const processQueue = async () => {
      if (syncQueue.length === 0 || processingRef.current) return;
      processingRef.current = true;
      setSaving(true);
      try {
      const queue = [...syncQueue];
      const successfulIds = [];
      // Tareas que el servidor rechazó de verdad (no un corte de red) —
      // ej. una foto que no pasa la validación de tipo/tamaño. Reintentar
      // esas por siempre solo bloquearía para siempre el resto de la cola
      // (una recepción o despacho detrás no tiene por qué esperar a que
      // se resuelva una foto rota) — se descartan y se avisa una vez.
      const failedIds = [];

      for (const task of queue) {
        let res;
        let networkError = false;
        try {
          if (task.type === 'recepcion') {
            res = await fetch('/api/items', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(task.payload)
            });
          } else if (task.type === 'despacho') {
            res = await fetch('/api/movimientos', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(task.payload)
            });
          } else if (task.type === 'ejecucion') {
            res = await fetch('/api/ejecuciones', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(task.payload)
            });
          } else if (task.type === 'foto') {
            res = await fetch('/api/photos', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(task.payload)
            });
          } else if (task.type === 'item_edit') {
            res = await fetch(`/api/items/${task.payload.id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(task.payload.data)
            });
          }
        } catch (err) {
          networkError = true;
        }

        if (res && res.ok) {
          successfulIds.push(task.tempId);
        } else if (networkError) {
          // Sin señal real todavía: se detiene acá y se reintenta todo
          // (esta y las siguientes) la próxima vez que vuelva la conexión.
          break;
        } else {
          failedIds.push(task.tempId);
          const err = await res?.json().catch(() => ({}));
          showToast?.(err?.error || `No se pudo sincronizar una tarea pendiente (${task.type}).`, 'error');
        }
      }

      if (successfulIds.length > 0 || failedIds.length > 0) {
        setSyncQueue(prev => {
          const remaining = prev.filter(t => !successfulIds.includes(t.tempId) && !failedIds.includes(t.tempId));
          localStorage.setItem('noatum_sync_queue', JSON.stringify(remaining));
          return remaining;
        });
        await refreshData();
      }
      } finally {
        setSaving(false);
        processingRef.current = false;
      }
    };

    if (online) {
      processQueue();
    }
  }, [online, syncQueue, setSyncQueue, setSaving, refreshData, showToast]);

  // Cancela una tarea encolada que todavía no se sincronizó (ej. el
  // usuario descarta una foto offline antes de que vuelva la conexión) —
  // sin esto, borrarla solo de la vista local no evitaría que igual se
  // suba sola apenas haya señal.
  const cancelQueuedTask = useCallback((tempId) => {
    setSyncQueue(prev => {
      const remaining = prev.filter(t => t.tempId !== tempId);
      localStorage.setItem('noatum_sync_queue', JSON.stringify(remaining));
      return remaining;
    });
  }, [setSyncQueue]);

  return { handleOfflineSave, cancelQueuedTask };
}
