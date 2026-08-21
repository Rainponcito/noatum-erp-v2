import { useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

// refresca el token 5 min antes de que venza (dura 1h)
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
const REFRESH_DEBOUNCE_MS = 250;
// red de respaldo: un evento puntual (sobre todo DELETE) se puede perder aunque
// el canal esté "conectado". No bajar mucho más o satura al servidor.
const POLL_FALLBACK_MS = 3_000;

const REFRESH_TABLES = [
  'catalogos',
  'ejecuciones',
  'evidencias',
  'validaciones',
  'recepciones',
  'recepcion_lineas',
  'instrumentos_catalogo',
  'programas_preservacion',
  'preservaciones',
  'evidencias_preservacion',
  'clasificacion_preservacion_historial',
  'protocolos_preservacion',
  'protocolo_instrumentos',
  'protocolo_actividades',
  'protocolo_evidencias',
  'protocolo_aprobaciones',
  'protocolo_historial',
  'protocolo_pdfs',
  'protocolo_correo_historial',
  'cambios_ubicacion',
  'cargas_descargas_camion',
  'guias_despacho',
];

function applyChange(setter, idKey, tableLabel) {
  return (payload) => {
    console.log(`[Realtime] ${tableLabel} ${payload.eventType}`, payload.new || payload.old);
    setter((prev) => {
      if (payload.eventType === 'DELETE') {
        const oldId = payload.old?.[idKey];
        return prev.filter((row) => row[idKey] !== oldId);
      }
      const next = payload.new;
      const nextId = next?.[idKey];
      const exists = prev.some((row) => row[idKey] === nextId);
      if (exists) return prev.map((row) => (row[idKey] === nextId ? next : row));
      return [...prev, next];
    });
  };
}

// Items y movimientos mergean directo (listas más calientes); el resto
// dispara refreshData() debounced, más seguro para vistas compuestas donde
// un guardado toca varias tablas.
//
// Esta app no usa Supabase Auth, la sesión es propia — por eso el navegador
// necesita el JWT de /api/auth/realtime-token para que RLS lo autentique.
//
// onActivityChange es para vistas con su propio resumen fuera de
// items/movimientos (RankingView) — sin esto quedaban pegadas a su poll de 20s.
export function useRealtimeSync({ enabled, setItems, setMovimientos, refreshData, onActivityChange }) {
  const [status, setStatus] = useState('disconnected'); // 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  const refreshDataRef = useRef(refreshData);
  refreshDataRef.current = refreshData;
  const onActivityChangeRef = useRef(onActivityChange);
  onActivityChangeRef.current = onActivityChange;

  useEffect(() => {
    if (!enabled) {
      setStatus('disconnected');
      return undefined;
    }

    let cancelled = false;
    let channel = null;
    let tokenTimer = null;
    let retryTimer = null;
    let refreshTimer = null;
    let activityTimer = null;
    let supabase;
    try {
      supabase = getSupabaseBrowserClient();
    } catch (err) {
      console.error('No se pudo iniciar Supabase Realtime:', err.message);
      setStatus('disconnected');
      return undefined;
    }

    async function fetchToken() {
      const res = await fetch('/api/auth/realtime-token');
      if (!res.ok) throw new Error('No se pudo obtener el token de tiempo real');
      return res.json(); // { token, expiresAt }
    }

    // ojo: re-suscribe el canal entero, no basta con setAuth() — un canal ya
    // suscripto no reevalúa RLS con la credencial nueva, y a los ~55min quedaba
    // "Conectado" pero sin recibir eventos, en silencio
    function scheduleTokenRefresh(expiresAt) {
      if (tokenTimer) clearTimeout(tokenTimer);
      const delay = Math.max(30_000, expiresAt - Date.now() - REFRESH_MARGIN_MS);
      tokenTimer = setTimeout(() => { connect(); }, delay);
    }

    function scheduleRefresh() {
      if (!refreshDataRef.current) return;
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { refreshDataRef.current?.(); }, REFRESH_DEBOUNCE_MS);
    }

    function scheduleActivity() {
      if (!onActivityChangeRef.current) return;
      if (activityTimer) clearTimeout(activityTimer);
      activityTimer = setTimeout(() => { onActivityChangeRef.current?.(); }, REFRESH_DEBOUNCE_MS);
    }

    async function connect() {
      setStatus((prev) => (prev === 'connected' ? prev : 'connecting'));
      try {
        const { token, expiresAt } = await fetchToken();
        if (cancelled) return;
        supabase.realtime.setAuth(token);
        if (channel) {
          supabase.removeChannel(channel);
          channel = null;
        }

        const handleItemsChange = applyChange(setItems, 'id', 'items');
        const handleMovimientosChange = applyChange(setMovimientos, 'id', 'movimientos');

        // items/movimientos aplican el merge directo Y disparan scheduleRefresh
        // como respaldo, por si un DELETE puntual no llegó a reflejarse
        let ch = supabase
          .channel('erp-global-operativo')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, (payload) => { handleItemsChange(payload); scheduleRefresh(); scheduleActivity(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'movimientos' }, (payload) => { handleMovimientosChange(payload); scheduleRefresh(); scheduleActivity(); });

        for (const table of REFRESH_TABLES) {
          ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => { scheduleRefresh(); scheduleActivity(); });
        }

        channel = ch.subscribe((channelStatus) => {
          if (cancelled) return;
          console.log('[Realtime] channel status:', channelStatus);
          if (channelStatus === 'SUBSCRIBED') {
            setStatus('connected');
            scheduleTokenRefresh(expiresAt);
          } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
            setStatus('reconnecting');
            retryTimer = setTimeout(connect, RETRY_DELAY_MS);
          } else if (channelStatus === 'CLOSED') {
            setStatus('disconnected');
          }
        });
      } catch {
        if (!cancelled) {
          setStatus('reconnecting');
          retryTimer = setTimeout(connect, RETRY_DELAY_MS);
        }
      }
    }

    // el evento 'online' llega antes que el WebSocket lo note por su cuenta
    function handleOnline() {
      if (!cancelled) connect();
    }
    window.addEventListener('online', handleOnline);

    connect();

    const pollTimer = setInterval(() => { refreshDataRef.current?.(); }, POLL_FALLBACK_MS);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      if (tokenTimer) clearTimeout(tokenTimer);
      if (retryTimer) clearTimeout(retryTimer);
      if (refreshTimer) clearTimeout(refreshTimer);
      if (activityTimer) clearTimeout(activityTimer);
      clearInterval(pollTimer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [enabled, setItems, setMovimientos]);

  return status;
}
