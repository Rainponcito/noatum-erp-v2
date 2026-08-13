import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
const PRESENCE_CHANNEL = 'erp-presence';

// Quién está usando la app ahora mismo (estilo "conectados" de Discord),
// vía Presence de Supabase Realtime — un único canal compartido por todos
// los dispositivos: cada cliente hace track() de su propio
// {username, name, role, avatar} al conectarse, y el evento 'sync' del
// canal devuelve el estado combinado de todos los conectados en ese
// momento (Supabase quita solo la entrada al cerrar/perder la conexión,
// sin necesidad de ninguna tabla ni de un "último visto" manual).
export function usePresence({ enabled, user }) {
  const [online, setOnline] = useState([]);
  const userRef = useRef(user);
  userRef.current = user;
  const channelRef = useRef(null);
  const lastPayloadRef = useRef(null);

  // Escape hatch imperativo genérico: vuelve a trackear el mismo canal ya
  // abierto mezclando campos nuevos sobre el último payload (ubicación
  // para "Mapa de Bodega" — zone/lat/lng/source —, o la vista actual para
  // el indicador de "conectados" del Header), sin abrir una segunda
  // conexión de Presence — todos siguen viéndose en el mismo canal
  // 'erp-presence', solo que ahora traen además ese dato agregado.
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
              const payload = { username: u.username, name: u.name || u.username, role: u.role, avatar: u.avatar || null };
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

    connect();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      if (tokenTimer) clearTimeout(tokenTimer);
      if (retryTimer) clearTimeout(retryTimer);
      if (channel) supabase.removeChannel(channel);
      channelRef.current = null;
      lastPayloadRef.current = null;
    };
  }, [enabled, user?.username, user?.name, user?.role, user?.avatar]);

  return { online, updatePresence };
}
