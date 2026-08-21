import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { signSession } from '@/lib/auth/session';
import { lookupGeo } from '@/lib/geoip';

// throttle de last_active_at: no hace falta un UPDATE por request, con un pulso
// cada tanto alcanza para que "Sesiones" muestre algo razonable
const TOUCH_THROTTLE_MS = 2 * 60 * 1000;

// exportada porque el label se recalcula siempre desde el user_agent guardado, no
// desde el string ya guardado en la fila — así un fix acá corrige el historial entero
export function parseDispositivo(userAgent = '') {
  const ua = userAgent || '';

  // ojo con el orden: iPhone/iPad traen "like Mac OS X" en el UA, si Mac se chequea
  // primero cualquier iPhone se detecta como Mac
  let os = 'dispositivo desconocido';
  if (/ipad/i.test(ua)) os = 'iPad';
  else if (/iphone/i.test(ua)) os = 'iPhone';
  else if (/ipod/i.test(ua)) os = 'iPod';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/macintosh|mac os x/i.test(ua)) os = 'Mac';
  else if (/linux/i.test(ua)) os = 'Linux';

  // en iOS, Chrome/Firefox/Edge/Opera corren sobre WebKit y se anuncian como
  // CriOS/FxiOS/EdgiOS/OPiOS, nunca "Chrome/" — por eso van antes que Safari
  let browser = 'Navegador';
  if (/edgios\//i.test(ua) || /edg\//i.test(ua)) browser = 'Edge';
  else if (/opios\//i.test(ua) || /opr\//i.test(ua)) browser = 'Opera';
  else if (/fxios\//i.test(ua)) browser = 'Firefox';
  else if (/crios\//i.test(ua)) browser = 'Chrome';
  else if (/chrome\//i.test(ua)) browser = 'Chrome';
  else if (/firefox\//i.test(ua)) browser = 'Firefox';
  else if (/safari\//i.test(ua)) browser = 'Safari';

  return `${browser} en ${os}`;
}

function getRequestMeta(request) {
  const userAgent = request?.headers?.get?.('user-agent') || '';
  const ip = request?.headers?.get?.('x-forwarded-for')?.split(',')[0]?.trim()
    || request?.headers?.get?.('x-real-ip')
    || null;
  return { userAgent, ip, dispositivo: parseDispositivo(userAgent) };
}

// genera un session id, registra en sesiones_activas (best-effort, no rompe el
// login si la tabla no existe) y devuelve el token firmado con ese id
export async function createSignedSession({ username, request }) {
  const sessionId = crypto.randomUUID();
  const { userAgent, ip, dispositivo } = getRequestMeta(request);
  // resuelto antes del insert para escribir una sola fila; lookupGeo tiene timeout corto
  const geo = await lookupGeo(ip);
  try {
    const supabase = getSupabaseAdmin();
    const row = { session_id: sessionId, username, dispositivo, user_agent: userAgent, ip };
    const geoRow = {
      geo_ciudad: geo?.ciudad || null,
      geo_region: geo?.region || null,
      geo_pais: geo?.pais || null,
      geo_pais_codigo: geo?.paisCodigo || null,
    };
    // 3 intentos en cascada, del más completo al más básico: las migraciones de geo
    // se corren a mano por separado, puede faltar solo geo_isp y sin esto el insert
    // entero fallaba (una columna inexistente tumba todo el insert)
    let { error } = await supabase.from('sesiones_activas').insert({ ...row, ...geoRow, geo_isp: geo?.institucion || null });
    if (error) {
      ({ error } = await supabase.from('sesiones_activas').insert({ ...row, ...geoRow }));
    }
    if (error) {
      const retry = await supabase.from('sesiones_activas').insert(row);
      if (retry.error) throw retry.error;
    }
  } catch (err) {
    console.error('[Sesiones] No se pudo registrar la sesión activa (¿falta correr la migración?):', err.message);
  }
  return signSession({ username, sid: sessionId });
}

// fail-open a propósito ante cualquier problema de infra — la única forma real de
// bloquear una sesión es que la persona la haya cerrado desde "Sesiones" (revoked_at)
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
      // no se espera: es solo un refresco de cortesía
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

// best-effort, nunca lanza — un logout tiene que funcionar aunque esto falle
export async function revokeSessionById(sessionId) {
  if (!sessionId) return;
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('sesiones_activas').update({ revoked_at: new Date().toISOString() }).eq('session_id', sessionId);
  } catch (err) {
    console.error('[Sesiones] No se pudo marcar la sesión como cerrada:', err.message);
  }
}
