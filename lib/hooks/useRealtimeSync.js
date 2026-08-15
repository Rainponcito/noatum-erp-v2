import { useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

// Refresca el token de Realtime 5 minutos antes de que venza (el token
// dura 1 hora, ver /api/auth/realtime-token) — nunca esperando a que el
// canal se caiga por credencial vencida.
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 5000;
const REFRESH_DEBOUNCE_MS = 250;
// Red de respaldo: aunque el canal reporte "conectado", un evento
// puntual (sobre todo DELETE) puede perderse por motivos que no siempre
// se pueden diagnosticar a distancia con certeza total — un refresh
// completo cada 3s garantiza que ningún cambio quede desactualizado más
// que eso, sin depender de que el usuario recargue la página a mano. No
// se puede bajar más que esto sin arriesgar sobrecargar el servidor y la
// base de datos con cada dispositivo conectado.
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

// Sincronización global en tiempo real vía Supabase Realtime (Postgres
// Changes), con un refresh completo cada POLL_FALLBACK_MS como red de
// respaldo (ver comentario en esa constante). Items y movimientos se
// mergean directo porque son las listas más calientes. El resto de tablas
// dispara un refreshData() debounced: es más seguro para vistas compuestas
// (Recepciones, Preservación, catálogos, validaciones, evidencias) donde un
// mismo guardado puede tocar varias tablas relacionadas.
//
// Esta app no usa Supabase Auth — la sesión es propia (cookie + rol
// verificado en el servidor). Por eso el navegador necesita un JWT
// firmado por el propio backend (/api/auth/realtime-token, ver
// lib/auth/realtimeJwt.js) para que Realtime lo autentique como
// "authenticated" y las políticas RLS (ver
// supabase/migrations/2026_realtime_stock_movimientos.sql) decidan qué
// filas puede recibir según su rol real.
// `onActivityChange` es para vistas que calculan su PROPIO resumen fuera
// de items/movimientos/refreshData (hoy solo RankingView — Avance por
// Turno agrega movimientos + cambios_ubicacion + protocolo_historial +
// guias_despacho + cargas_descargas_camion en su propia consulta). Sin
// esto, esas vistas quedaban pegadas a su propio poll (cada 20s en
// RankingView) mientras el resto de la app (Recepciones, Despachos) se
// sentía instantáneo — mismo mecanismo (avisar ante cualquier cambio
// relevante, debounced) que ya usa scheduleRefresh, solo que en vez de
// refrescar los datos de la app entera, prende un aviso liviano para
// que quien esté escuchando decida qué volver a pedir.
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

    // Re-suscribe el canal entero en cada renovación de token, en vez de
    // solo llamar a supabase.realtime.setAuth() sobre el canal ya abierto:
    // un canal de postgres_changes ya suscripto NO vuelve a evaluar sus
    // políticas RLS con la credencial nueva, así que después de la primera
    // renovación (~55min) seguía mostrando "Conectado" pero Supabase
    // dejaba de mandar eventos en silencio, sin ningún error visible —
    // exactamente "funcionaba al toque y dejó de andar solo" reportado en
    // producción. Re-suscribir es la única forma confiable de que el
    // filtro tome el token nuevo.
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

        // Items y movimientos mergeaban SOLO por applyChange (directo, sin
        // pasar por refreshData) — más rápido cuando llega, pero un evento
        // puntual perdido (sobre todo DELETE, ver comentario de
        // POLL_FALLBACK_MS) se quedaba sin red de respaldo hasta el
        // próximo poll de 3s. Recepciones y el resto de REFRESH_TABLES ya
        // tenían ese respaldo (scheduleRefresh además del propio poll) y
        // por eso nunca fallaban en la práctica. Se agrega el mismo
        // respaldo acá: sigue aplicando el merge directo (rápido) y
        // ADEMÁS dispara un refreshData() completo por si ese merge
        // puntual no alcanzó a reflejar el cambio real.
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

    // El navegador avisa cuando vuelve la conexión antes de que el propio
    // WebSocket lo note — reconectar ahí ahorra los segundos de espera
    // del reintento automático.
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
