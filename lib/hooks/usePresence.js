import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
const PRESENCE_CHANNEL = 'erp-presence';
// tiempo en background antes de marcar desconectado; corto para no parpadear
// en un cambio de app rápido
const BACKGROUND_OFFLINE_MS = 8000;

// Presence de Supabase Realtime, un canal compartido por todos: cada cliente
// hace track() de {username, name, role, avatar} y 'sync' devuelve el estado
// combinado. Supabase limpia la entrada solo al desconectar.
export function usePresence({ enabled, user }) {
  const [online, setOnline] = useState([]);
  const userRef = useRef(user);
  userRef.current = user;
  const channelRef = useRef(null);
  const lastPayloadRef = useRef(null);

  // re-trackea el mismo canal mezclando campos nuevos (ubicación en el Mapa
  // de Bodega, vista actual en el Header) sin abrir una segunda conexión
  const updatePresence = useCallback((patch) => {
    const ch = channelRef.current;
    if (!ch) return;
    const next = { ...lastPayloadRef.current, ...patch, updatedAt: Date.now() };
    lastPayloadRef.current = next;
    ch.track(next);
  }, []);

  useEffect(() => {
    if (!enabled || !user?.username) {
      setOnline([]);
      return undefined;
    }

    let cancelled = false;
    let channel = null;
    let tokenTimer = null;
    let retryTimer = null;
    let supabase;
    try {
      supabase = getSupabaseBrowserClient();
    } catch (err) {
      console.error('No se pudo iniciar Supabase Realtime (presencia):', err.message);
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

    function syncOnline() {
      if (!channel) return;
      const state = channel.presenceState();
      const users = Object.values(state)
        .map((entries) => entries[entries.length - 1])
        .filter(Boolean)
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      setOnline(users);
    }

    async function connect() {
      try {
        await refreshToken();
        if (cancelled) return;

        channel = supabase.channel(PRESENCE_CHANNEL, { config: { presence: { key: user.username } } });
        channel
          .on('presence', { event: 'sync' }, syncOnline)
          .subscribe(async (status) => {
            if (cancelled) return;
            if (status === 'SUBSCRIBED') {
              const u = userRef.current;
              // mezcla sobre lo último trackeado, para no perder datos de updatePresence() en un reconnect
              const payload = { ...lastPayloadRef.current, username: u.username, name: u.name || u.username, role: u.role, avatar: u.avatar || null };
              channelRef.current = channel;
              lastPayloadRef.current = payload;
              await channel.track(payload);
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

    // en Safari/iOS, bloquear el teléfono deja el socket de Realtime "zombie"
    // sin disparar 'offline' — nadie se entera hasta el timeout del server.
    // 'visibilitychange' sí es confiable, así que lo manejamos a mano:
    // oculto > BACKGROUND_OFFLINE_MS -> untrack (desaparece de Conectados);
    // vuelve a primer plano -> reconexión completa (el canal viejo puede estar zombie)
    let hiddenTimer = null;
    function handleVisibilityChange() {
      if (cancelled) return;
      if (document.visibilityState === 'hidden') {
        if (hiddenTimer) clearTimeout(hiddenTimer);
        hiddenTimer = setTimeout(() => {
          hiddenTimer = null;
          channel?.untrack().catch(() => {});
        }, BACKGROUND_OFFLINE_MS);
      } else if (document.visibilityState === 'visible') {
        if (hiddenTimer) {
          // volvió antes de marcarse desconectado, no hace falta reconectar
          clearTimeout(hiddenTimer);
          hiddenTimer = null;
          return;
        }
        if (tokenTimer) clearTimeout(tokenTimer);
        if (retryTimer) clearTimeout(retryTimer);
        if (channel) supabase.removeChannel(channel);
        channel = null;
        channelRef.current = null;
        connect();
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    // Safari puede restaurar la página desde bfcache con el socket ya muerto;
    // pageshow con persisted=true detecta ese caso
    function handlePageShow(e) {
      if (e.persisted) handleVisibilityChange();
    }
    window.addEventListener('pageshow', handlePageShow);

    connect();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      if (hiddenTimer) clearTimeout(hiddenTimer);
      if (tokenTimer) clearTimeout(tokenTimer);
      if (retryTimer) clearTimeout(retryTimer);
      if (channel) supabase.removeChannel(channel);
      channelRef.current = null;
      lastPayloadRef.current = null;
    };
  }, [enabled, user?.username, user?.name, user?.role, user?.avatar]);

  return { online, updatePresence };
}
