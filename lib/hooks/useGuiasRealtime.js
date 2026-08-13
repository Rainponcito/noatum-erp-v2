import { useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

// Mismos tiempos que useProtocoloRealtime.js / useRealtimeSync.js.
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
const REFETCH_DEBOUNCE_MS = 400;

// Sincronización en tiempo real de la cola de "Guías a chequear" — a
// diferencia de useProtocoloRealtime.js (que sigue UN protocolo puntual),
// acá se escucha la tabla completa sin filtrar por id: varias personas
// miran la misma cola compartida (quién subió, quién tomó, quién
// finalizó cada guía) y necesitan verse los cambios entre sí sin
// recargar la página.
export function useGuiasRealtime({ enabled, onChange }) {
  const [status, setStatus] = useState('disconnected');
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // Nombre de canal único por instancia — la lista (GuiasDespachoView) y
  // el modal de chequeo (ChequeoGuiaModal) pueden estar montados al mismo
  // tiempo, cada uno con su propia suscripción independiente.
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

        // Sin esto, cada CHANNEL_ERROR/TIMED_OUT o evento 'online' llamaba
        // a connect() de nuevo reasignando `channel` sin soltar el
        // anterior — con una señal intermitente en la tablet de bodega,
        // cada reconexión dejaba una suscripción vieja viva de más,
        // así que un solo cambio en la tabla terminaba disparando N
        // refetch simultáneos (uno por cada canal acumulado).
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
              // Todo lo que haya cambiado mientras el dispositivo estuvo
              // desconectado (sin internet) no llega como evento — Realtime
              // no guarda un historial para reproducir al reconectar, y un
              // push tampoco se puede entregar sin red en el momento. Por
              // eso cada conexión exitosa (la primera y cualquier
              // reconexión) fuerza una recarga completa: así la persona
              // queda al día apenas vuelve a tener señal, sin depender de
              // haber recibido el aviso en tiempo real.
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
