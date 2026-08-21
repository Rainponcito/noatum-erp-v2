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
  // true mientras se están mostrando datos del snapshot local, no de una carga real
  const [showingCachedSnapshot, setShowingCachedSnapshot] = useState(false);

  const refreshData = useCallback(async () => {
    try {
      // cada promesa atrapa su propio error — si una falla no tira abajo las demás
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

      // guarda snapshot para poder mostrar algo si la app abre sin conexión
      try {
        localStorage.setItem('noatum_data_snapshot', JSON.stringify({
          items: nextItems, movimientos: nextMovs, ejecuciones: nextExecs,
          catalogos: nextCatalogos, validaciones: nextValidaciones,
          savedAt: Date.now(),
        }));
      } catch (err) {
        // localStorage lleno, no es grave, queda el snapshot anterior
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

      // pinta el snapshot antes de esperar la red, para no mostrar "0 materiales"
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
      // ya hay algo pintado, no bloquea el arranque esperando la red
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
