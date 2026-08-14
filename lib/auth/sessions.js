import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { signSession } from '@/lib/auth/session';
import { lookupGeo } from '@/lib/geoip';

// Cuánto tiempo puede pasar antes de refrescar `last_active_at` en la fila
// de la sesión — evita un UPDATE en cada request que pasa por requireRole()
// cuando en la práctica alcanza con un pulso cada tanto para que la
// pestaña "Sesiones" muestre algo razonable ("hace un momento" / "hace 3
// días") sin convertir cada llamada autenticada en una escritura a la DB.
const TOUCH_THROTTLE_MS = 2 * 60 * 1000;

function parseDispositivo(userAgent = '') {
  const ua = userAgent || '';
  let os = 'dispositivo desconocido';
  if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os|macintosh/i.test(ua)) os = 'Mac';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ios/i.test(ua)) os = 'iOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Navegador';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\//i.test(ua)) browser = 'Opera';
  else if (/chrome\//i.test(ua) && !/edg\//i.test(ua)) browser = 'Chrome';
  else if (/firefox\//i.test(ua)) browser = 'Firefox';
  else if (/safari\//i.test(ua) && !/chrome\//i.test(ua)) browser = 'Safari';

  return `${browser} en ${os}`;
}

function getRequestMeta(request) {
  const userAgent = request?.headers?.get?.('user-agent') || '';
  const ip = request?.headers?.get?.('x-forwarded-for')?.split(',')[0]?.trim()
    || request?.headers?.get?.('x-real-ip')
    || null;
  return { userAgent, ip, dispositivo: parseDispositivo(userAgent) };
}

// Reemplaza el `signSession({ username })` directo en login/switch/oauth-sync:
// genera un id de sesión nuevo, intenta dejar registro en sesiones_activas
// (best-effort — si la tabla todavía no existe, se loguea y se sigue sin
// romper el login) y devuelve el token firmado con ese id embebido.
export async function createSignedSession({ username, request }) {
  const sessionId = crypto.randomUUID();
  const { userAgent, ip, dispositivo } = getRequestMeta(request);
  // Se resuelve ANTES del insert (una sola fila, una sola escritura) en
  // vez de actualizar la fila después — lookupGeo ya tiene su propio
  // timeout corto, así que esto nunca deja al login esperando de más.
  const geo = await lookupGeo(ip);
  try {
    const supabase = getSupabaseAdmin();
    const row = { session_id: sessionId, username, dispositivo, user_agent: userAgent, ip };
    const { error } = await supabase.from('sesiones_activas').insert({
      ...row,
      geo_ciudad: geo?.ciudad || null,
      geo_region: geo?.region || null,
      geo_pais: geo?.pais || null,
    });
    if (error) {
      // Probablemente faltan las columnas geo_* (falta correr
      // 2026_sesiones_activas_geo.sql) — reintenta sin ellas para que
      // el registro base (IP, dispositivo) no se pierda mientras tanto.
      const retry = await supabase.from('sesiones_activas').insert(row);
      if (retry.error) throw retry.error;
    }
  } catch (err) {
    console.error('[Sesiones] No se pudo registrar la sesión activa (¿falta correr la migración?):', err.message);
  }
  return signSession({ username, sid: sessionId });
}

// Llamado desde requireRole() en cada request autenticado. Fail-open a
// propósito en cualquier escenario de infraestructura (tabla sin migrar,
// error de red, fila no encontrada): la única forma de bloquear una
// sesión es que la propia persona la haya cerrado explícitamente desde
// "Sesiones" (revoked_at seteado). Nunca deja a alguien afuera por un
// problema que no tiene nada que ver con si su sesión es válida.
export async function checkSessionRevoked(sessionId) {
  if (!sessionId) return false;
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('sesiones_activas')
      .select('revoked_at, last_active_at')
      .eq('session_id', sessionId)
      .maybeSingle();
    if (error || !data) return false;
    if (data.revoked_at) return true;

    const lastActive = data.last_active_at ? new Date(data.last_active_at).getTime() : 0;
    if (Date.now() - lastActive > TOUCH_THROTTLE_MS) {
      // No se espera el resultado: es un refresco de cortesía, no debe
      // demorar la respuesta real del endpoint que llamó a requireRole().
      supabase
        .from('sesiones_activas')
        .update({ last_active_at: new Date().toISOString() })
        .eq('session_id', sessionId)
        .then(() => {}, () => {});
    }
    return false;
  } catch {
    return false;
  }
}

// Best-effort: marcar como cerrada la sesión actual al hacer logout
// explícito, para que no siga apareciendo "activa" en la lista de otro
// dispositivo. Nunca lanza — un logout debe funcionar aunque esto falle.
export async function revokeSessionById(sessionId) {
  if (!sessionId) return;
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('sesiones_activas').update({ revoked_at: new Date().toISOString() }).eq('session_id', sessionId);
  } catch (err) {
    console.error('[Sesiones] No se pudo marcar la sesión como cerrada:', err.message);
  }
}
