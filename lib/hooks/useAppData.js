import { useState, useEffect, useCallback } from 'react';
import { materialesService } from '@/lib/services/materialesService';
import { movimientosService } from '@/lib/services/movimientosService';
import { preservacionService } from '@/lib/services/preservacionService';
import { catalogosService } from '@/lib/services/catalogosService';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { DEFAULT_HEADERS } from '@/lib/constants';

export function useAppData() {
  const [items, setItems] = useState([]);
  const [ejecuciones, setEjecuciones] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [catalogos, setCatalogos] = useState({
    proveedores: [], custodios: [], ubicaciones: [], unidades: [],
    tiposResguardo: [], turnos: [], estadosCheck: [], responsables: [],
    trabajosRealizados: [], frecuenciasMantenimiento: [], tiposMantenimiento: [],
    estadosBodega: [], tiposAlmacenamiento: []
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(true);
  const [syncQueue, setSyncQueue] = useState([]);
  const [customHeaders, setCustomHeaders] = useState(DEFAULT_HEADERS);
  const [storageWarning, setStorageWarning] = useState(false);

  const [validaciones, setValidaciones] = useState([]);
  const [loadError, setLoadError] = useState(null);
  // true mientras se muestran datos hidratados desde el snapshot local
  // (ver más abajo) y todavía no se confirmó ninguna carga real por red
  // en esta sesión — para poder avisar en la UI que es la última foto
  // conocida, no el estado actual real.
  const [showingCachedSnapshot, setShowingCachedSnapshot] = useState(false);

  const refreshData = useCallback(async () => {
    try {
      // Cada llamada atrapa su propio error/timeout (antes solo las 2
      // últimas lo hacían) — con Promise.all a secas, una sola de las 4
      // primeras fallando o demorándose de más (ver fetchWithTimeout en
      // los services) tiraba abajo TODA la carga, aunque las otras 3 ya
      // hubieran respondido bien.
      const [resItems, resExecs, resMovs, resCats, resStatus, resValidaciones] = await Promise.all([
        materialesService.getAll().catch(() => []),
        preservacionService.getAll().catch(() => []),
        movimientosService.getAll().catch(() => []),
        catalogosService.getAll().catch(() => null),
        fetchWithTimeout('/api/status').then(r => r.json()).catch(() => ({ online: navigator.onLine })),
        fetchWithTimeout('/api/validaciones').then(r => r.json()).catch(() => []),
      ]);
      const nextItems = Array.isArray(resItems) ? resItems : [];
      const nextExecs = Array.isArray(resExecs) ? resExecs : [];
      const nextMovs = Array.isArray(resMovs) ? resMovs : [];
      const nextValidaciones = Array.isArray(resValidaciones) ? resValidaciones : [];
      const defaults = {
        proveedores: [], custodios: [], ubicaciones: [], unidades: [],
        tiposResguardo: [], turnos: [], estadosCheck: [], responsables: [],
        trabajosRealizados: [], frecuenciasMantenimiento: [], tiposMantenimiento: [],
        estadosBodega: [], tiposAlmacenamiento: []
      };
      const nextCatalogos = { ...defaults, ...(resCats || {}) };

      setItems(nextItems);
      setEjecuciones(nextExecs);
      setMovimientos(nextMovs);
      setValidaciones(nextValidaciones);
      setCatalogos(nextCatalogos);
      if (resStatus && typeof resStatus.online === 'boolean') {
        setOnline(resStatus.online);
      }
      setLoadError(null);
      setShowingCachedSnapshot(false);

      // Snapshot local de la última carga real y exitosa — para que si
      // se abre la app de cero sin conexión (pestaña nueva, dispositivo
      // recién reiniciado), se vea la última foto conocida de materiales/
      // stock/movimientos en vez de una pantalla vacía. Nunca reemplaza a
      // la carga real por red: si hay conexión, esto se sobreescribe acá
      // mismo apenas se confirma la respuesta.
      try {
        localStorage.setItem('noatum_data_snapshot', JSON.stringify({
          items: nextItems, movimientos: nextMovs, ejecuciones: nextExecs,
          catalogos: nextCatalogos, validaciones: nextValidaciones,
          savedAt: Date.now(),
        }));
      } catch (err) {
        // Cuota de localStorage llena — no es crítico (el snapshot es solo
        // una mejora de UX offline), se ignora y sigue con lo que ya
        // estaba guardado.
      }
    } catch (err) {
      console.error("Failed to refresh data", err);
      setLoadError(err.message || 'Error al cargar los datos');
    }
  }, []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    let hidrataSnapshot = false;

    if (typeof window !== 'undefined') {
      const q = localStorage.getItem('noatum_sync_queue');
      if (q) {
        try { setSyncQueue(JSON.parse(q)); } catch (err) {}
      }
      const storedHeaders = localStorage.getItem('noatum_custom_headers');
      if (storedHeaders) {
        try { setCustomHeaders(prev => ({ ...prev, ...JSON.parse(storedHeaders) })); } catch (err) {}
      }

      // Hidrata con la última foto conocida ANTES de intentar la carga
      // real por red: si el dispositivo abre la app de cero sin conexión
      // (pestaña nueva, recién reiniciado), esto evita la pantalla vacía
      // de "0 materiales" — se ve lo último sincronizado hasta que vuelva
      // la señal y refreshData() lo reemplace por datos frescos.
      const snapshotRaw = localStorage.getItem('noatum_data_snapshot');
      if (snapshotRaw) {
        try {
          const snap = JSON.parse(snapshotRaw);
          if (Array.isArray(snap.items)) setItems(snap.items);
          if (Array.isArray(snap.movimientos)) setMovimientos(snap.movimientos);
          if (Array.isArray(snap.ejecuciones)) setEjecuciones(snap.ejecuciones);
          if (Array.isArray(snap.validaciones)) setValidaciones(snap.validaciones);
          if (snap.catalogos) setCatalogos(prev => ({ ...prev, ...snap.catalogos }));
          setShowingCachedSnapshot(true);
          hidrataSnapshot = true;
        } catch (err) {}
      }
    }

    if (hidrataSnapshot) {
      // Ya hay algo real para mostrar (la última foto conocida) — no
      // tiene sentido bloquear el arranque esperando la red, sea porque
      // no hay conexión o porque es muy lenta (2G/3G). refreshData()
      // sigue corriendo en segundo plano y reemplaza estos datos apenas
      // consiga una respuesta real, más rápido o más lento según la
      // señal, pero sin dejar a la persona mirando la pantalla de carga
      // mientras tanto.
      setLoading(false);
      refreshData();
    } else {
      (async () => {
        await refreshData();
        setLoading(false);
      })();
    }
  }, [refreshData]);

  return {
    items, setItems,
    ejecuciones, setEjecuciones,
    movimientos, setMovimientos,
    catalogos, setCatalogos,
    loading, setLoading,
    saving, setSaving,
    online, setOnline,
    syncQueue, setSyncQueue,
    customHeaders, setCustomHeaders,
    storageWarning, setStorageWarning,
    validaciones, setValidaciones,
    loadError,
    showingCachedSnapshot,
    refreshData
  };
}
