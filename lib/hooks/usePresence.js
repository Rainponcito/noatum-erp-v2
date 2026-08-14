import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
const PRESENCE_CHANNEL = 'erp-presence';
// Cuánto tiempo en segundo plano antes de marcar el dispositivo como
// desconectado para el resto — ver el listener de 'visibilitychange' más
// abajo. Corto a propósito: es la ventana de "cambié de app un segundo y
// volví" donde no vale la pena parpadear el estado para todos.
const BACKGROUND_OFFLINE_MS = 8000;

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
              // Se mezcla sobre lo último trackeado (no se pisa de cero)
              // para que una reconexión — retry, o al volver de segundo
              // plano — no borre datos agregados por updatePresence()
              // (ej. la vista actual del Header, o la ubicación en el
              // Mapa de Bodega) que nada tiene que ver con este reconnect.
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

    // El bug real detrás de "en el celular no aparece en tiempo real": al
    // bloquear el teléfono o cambiar de app, el navegador (sobre todo
    // Safari/iOS) congela los timers de la pestaña y puede dejar el
    // socket de Realtime "zombie" — ni cerrado ni funcionando — sin
    // disparar 'offline' (la red sigue arriba) ni ningún evento de
    // desconexión limpia. Ni este dispositivo ni el resto se enteran del
    // cambio hasta que el timeout propio del servidor de Realtime lo
    // detecta, que puede tardar bastante más de lo que alguien
    // esperaría de algo "en vivo".
    //
    // 'visibilitychange' SÍ dispara confiablemente en todos los
    // navegadores (incluido el WebView de la app nativa, ver
    // capacitor.config.ts) apenas la pestaña pasa a segundo plano o
    // vuelve — se usa para manejar las dos direcciones a mano en vez de
    // esperar al servidor:
    //  - Al ocultarse por más de BACKGROUND_OFFLINE_MS: se hace
    //    untrack() (sin cerrar el canal) — este dispositivo desaparece
    //    de "Conectados" para todos los demás de inmediato. El timer
    //    (no el evento en sí) evita el parpadeo de cambiar de app un
    //    segundo y volver.
    //  - Al volver a primer plano: se fuerza una reconexión completa
    //    (se descarta el canal viejo, puede estar zombie, y se conecta
    //    de cero) — vuelve a aparecer "conectado" al toque, Y de paso
    //    se resincroniza con el estado real del servidor en vez de
    //    seguir mostrando a los demás tal cual quedaron congelados.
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
          // Volvió antes de que se marcara desconectado — nunca llegó a
          // salir de "Conectados" para nadie, no hace falta reconectar.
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
    // Safari puede restaurar la página desde la bfcache (navegación
    // atrás/adelante) sin recargarla — el socket que traía ya está
    // muerto en ese punto. 'pageshow' con persisted=true es la señal
    // estándar para detectar justo ese caso.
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
