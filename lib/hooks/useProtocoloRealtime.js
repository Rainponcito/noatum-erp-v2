import { useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

// Mismos tiempos que useRealtimeSync.js (Stock/Movimientos).
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
// Varias tablas del protocolo cambian juntas en un mismo guardado (ej.
// persist() actualiza instrumentos+actividades+aprobaciones a la vez) --
// esto evita disparar un refetch por cada evento individual.
const REFETCH_DEBOUNCE_MS = 400;

const TABLAS_HIJAS = ['protocolo_instrumentos', 'protocolo_actividades', 'protocolo_evidencias', 'protocolo_aprobaciones'];

// Sincronización en tiempo real del Protocolo Digital vía Supabase
// Realtime (Postgres Changes) — reemplaza el sondeo fijo de 6s que tenía
// ProtocoloDigitalModal.jsx.
//
// A diferencia de items/movimientos (useRealtimeSync.js), acá NO se
// mergea cada fila individualmente: instrumentos/actividades/
// aprobaciones tienen formas de identidad distintas entre sí (uuid,
// posición de array mientras no están guardados, rol) y mergear granular
// por tabla arriesgaba reintroducir la clase de bug de duplicado ya
// corregida en movimientos (ver commit "Fix: despacho descontaba stock
// por duplicado"). En cambio, cualquier cambio detectado en las tablas
// del protocolo dispara un único refetch completo (mismo endpoint
// atómico que ya usaba el sondeo original) — pero solo cuando algo
// realmente cambió, nunca a ciegas cada N segundos.
export function useProtocoloRealtime({ enabled, protocoloId, onChange }) {
  const [status, setStatus] = useState('disconnected');
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!enabled || !protocoloId) {
      setStatus('disconnected');
      return undefined;
    }

    let cancelled = false;
    let channel = null;
    let tokenTimer = null;
    let retryTimer = null;
    let refetchTimer = null;
    let supabase;
    try {
      supabase = getSupabaseBrowserClient();
    } catch (err) {
      console.error('No se pudo iniciar Supabase Realtime (protocolo):', err.message);
      setStatus('disconnected');
      return undefined;
    }

    async function refreshToken() {
      const res = await fetch('/api/auth/realtime-token');
      if (!res.ok) throw new Error('No se pudo obtener el token de tiempo real');
      const { token, expiresAt } = await res.json();
      supabase.realtime.setAuth(token);
      if (tokenTimer) clearTimeout(tokenTimer);
      const delay = Math.max(30_000, expiresAt - Date.now() - REFRESH_MARGIN_MS);
      tokenTimer = setTimeout(() => { refreshToken().catch(() => {}); }, delay);
    }

    function scheduleRefetch() {
      if (refetchTimer) clearTimeout(refetchTimer);
      refetchTimer = setTimeout(() => { onChangeRef.current?.(); }, REFETCH_DEBOUNCE_MS);
    }

    async function connect() {
      setStatus((prev) => (prev === 'connected' ? prev : 'connecting'));
      try {
        await refreshToken();
        if (cancelled) return;

        let ch = supabase
          .channel(`erp-protocolo-${protocoloId}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'protocolos_preservacion', filter: `id=eq.${protocoloId}` }, scheduleRefetch);
        for (const tabla of TABLAS_HIJAS) {
          ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: tabla, filter: `protocolo_id=eq.${protocoloId}` }, scheduleRefetch);
        }
        channel = ch.subscribe((channelStatus) => {
          if (cancelled) return;
          if (channelStatus === 'SUBSCRIBED') {
            setStatus('connected');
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

    function handleOnline() {
      if (!cancelled) connect();
    }
    window.addEventListener('online', handleOnline);

    connect();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      if (tokenTimer) clearTimeout(tokenTimer);
      if (retryTimer) clearTimeout(retryTimer);
      if (refetchTimer) clearTimeout(refetchTimer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [enabled, protocoloId]);

  return status;
}
