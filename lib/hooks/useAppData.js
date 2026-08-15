import { useState, useEffect, useCallback, useRef } from 'react';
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
  // Diagnóstico de rendimiento visible en pantalla sin DevTools (para poder
  // ver desde el celular/tablet cuánto tarda la carga) — separa cuánto de
  // la demora es trabajo real en Supabase (serverMs, lo mide /api/app-data)
  // de cuánto es red/latencia entre el dispositivo y Vercel.
  const [loadTimings, setLoadTimings] = useState(null);
  // Serializar items+movimientos completos (miles de filas) para el
  // snapshot offline es pesado — no vale la pena repetirlo en cada
  // refreshData() (dispara en cada cambio real por Realtime, ver
  // useRealtimeSync.js). Alcanza con refrescar el snapshot cada ciertos
  // segundos: sigue siendo casi al instante para el caso real (abrir la
  // app sin conexión) sin bloquear el hilo principal a cada rato.
  const lastSnapshotAtRef = useRef(0);
  const SNAPSHOT_MIN_INTERVAL_MS = 15_000;

  const timed = useCallback(async (label, promise) => {
    const t0 = performance.now();
    try {
      const result = await promise;
      return { label, ms: Math.round(performance.now() - t0), result, ok: true };
    } catch (err) {
      return { label, ms: Math.round(performance.now() - t0), error: err, ok: false };
    }
  }, []);

  const refreshData = useCallback(async () => {
    const totalT0 = performance.now();
    try {
      const tAppData = await timed('app-data', (async () => {
        const res = await fetch('/api/app-data');
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Error al cargar los datos de la aplicación');
        return json;
      })());
      const data = tAppData.result || {};
      const resItems = data.items, resExecs = data.ejecuciones, resMovs = data.movimientos, resCats = data.catalogos,
        resStatus = tAppData.ok ? data.status : { online: navigator.onLine }, resValidaciones = data.validaciones;
      setLoadTimings({
        totalMs: Math.round(performance.now() - totalT0),
        appData: { ms: tAppData.ms, ok: tAppData.ok, serverMs: data._serverMs },
        items: { count: Array.isArray(resItems) ? resItems.length : null },
        ejecuciones: { count: Array.isArray(resExecs) ? resExecs.length : null },
        movimientos: { count: Array.isArray(resMovs) ? resMovs.length : null },
        at: new Date().toISOString(),
      });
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
      // mismo apenas se confirma la respuesta (con el throttle de arriba).
      const now = Date.now();
      if (now - lastSnapshotAtRef.current >= SNAPSHOT_MIN_INTERVAL_MS) {
        lastSnapshotAtRef.current = now;
        try {
          localStorage.setItem('noatum_data_snapshot', JSON.stringify({
            items: nextItems, movimientos: nextMovs, ejecuciones: nextExecs,
            catalogos: nextCatalogos, validaciones: nextValidaciones,
            savedAt: now,
          }));
        } catch (err) {
          // Cuota de localStorage llena — no es crítico (el snapshot es solo
          // una mejora de UX offline), se ignora y sigue con lo que ya
          // estaba guardado.
        }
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
        } catch (err) {}
      }
    }

    (async () => {
      await refreshData();
      setLoading(false);
    })();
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
    loadTimings,
    refreshData
  };
}
