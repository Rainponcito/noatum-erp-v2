import { useEffect, useRef } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
const REFRESH_DEBOUNCE_MS = 400;
const TABLES = ['bodega_zonas', 'bodega_zona_poligonos'];

// mismo patrón que useRealtimeSync.js, acotado a las tablas del Mapa de
// Bodega, para que dos personas mapeando patios distintos se vean entre sí
export function useZonasRealtime({ enabled, onChange }) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!enabled) return undefined;

    let cancelled = false;
    let channel = null;
    let tokenTimer = null;
    let retryTimer = null;
    let refreshTimer = null;
    let supabase;
    try {
      supabase = getSupabaseBrowserClient();
    } catch {
      return undefined;
    }

    async function fetchToken() {
      const res = await fetch('/api/auth/realtime-token');
      if (!res.ok) throw new Error('No se pudo obtener el token de tiempo real');
      return res.json();
    }

    function scheduleTokenRefresh(expiresAt) {
      if (tokenTimer) clearTimeout(tokenTimer);
      const delay = Math.max(30_000, expiresAt - Date.now() - REFRESH_MARGIN_MS);
      tokenTimer = setTimeout(() => { connect(); }, delay);
    }

    function scheduleRefresh() {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { onChangeRef.current?.(); }, REFRESH_DEBOUNCE_MS);
    }

    async function connect() {
      try {
        const { token, expiresAt } = await fetchToken();
        if (cancelled) return;
        supabase.realtime.setAuth(token);
        if (channel) {
          supabase.removeChannel(channel);
          channel = null;
        }

        let ch = supabase.channel('mapa-bodega-zonas');
        for (const table of TABLES) {
          ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleRefresh);
        }

        channel = ch.subscribe((status) => {
          if (cancelled) return;
          if (status === 'SUBSCRIBED') {
            scheduleTokenRefresh(expiresAt);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            retryTimer = setTimeout(connect, RETRY_DELAY_MS);
          }
        });
      } catch {
        if (!cancelled) retryTimer = setTimeout(connect, RETRY_DELAY_MS);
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
      if (refreshTimer) clearTimeout(refreshTimer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [enabled]);
}
