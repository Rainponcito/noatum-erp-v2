import { useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

// Mismos tiempos que useProtocoloRealtime.js / useRealtimeSync.js.
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
const REFETCH_DEBOUNCE_MS = 400;

// Realtime de la cola de "Guías a chequear". A diferencia de
// useProtocoloRealtime.js, acá se escucha la tabla completa sin filtrar por
// id: varias personas comparten la misma cola.
export function useGuiasRealtime({ enabled, onChange }) {
  const [status, setStatus] = useState('disconnected');
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // canal único por instancia: lista y modal de chequeo pueden estar montados a la vez
  const channelNameRef = useRef(`erp-guias-despacho-${Math.random().toString(36).slice(2)}`);

  useEffect(() => {
    if (!enabled) {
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
      console.error('No se pudo iniciar Supabase Realtime (guías a chequear):', err.message);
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

        // ojo: sin este removeChannel, cada reconexión deja la suscripción vieja
        // viva y un solo cambio dispara N refetch (uno por canal acumulado)
        if (channel) supabase.removeChannel(channel);

        channel = supabase
          .channel(channelNameRef.current)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'guias_despacho' }, scheduleRefetch)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'guia_chequeo_items' }, scheduleRefetch)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'guia_numeros_extra' }, scheduleRefetch)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'guia_materiales_extra' }, scheduleRefetch)
          .subscribe((channelStatus) => {
            if (cancelled) return;
            if (channelStatus === 'SUBSCRIBED') {
              setStatus('connected');
              // Realtime no reproduce lo perdido mientras estuvo offline, así que
              // cada conexión exitosa fuerza un refetch completo
              scheduleRefetch();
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
  }, [enabled]);

  return status;
}
