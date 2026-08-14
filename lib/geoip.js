// Ubicación aproximada (ciudad/región/país) a partir de una IP pública —
// se llama UNA sola vez, al crear la sesión en el login (ver
// lib/auth/sessions.js), y el resultado queda guardado en la fila. Así
// la pestaña "Accesos" de Administración no depende de este servicio
// externo cada vez que alguien la abre, solo la primera vez.
//
// ipapi.co: sin API key, gratis hasta ~30.000 consultas/mes — de sobra
// para el volumen de logins de un ERP interno. Timeout corto a
// propósito: si el servicio está lento o caído, el login NO puede
// quedar esperando — sigue sin ubicación, nada más (fail-open, mismo
// criterio que el resto de lib/auth/sessions.js).
const TIMEOUT_MS = 1200;

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === '::1' || ip === '127.0.0.1') return true;
  if (/^10\./.test(ip)) return true;
  if (/^192\.168\./.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return false;
}

export async function lookupGeo(ip) {
  if (isPrivateIp(ip)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.error) return null;
    return {
      ciudad: data.city || null,
      region: data.region || null,
      pais: data.country_name || null,
    };
  } catch {
    return null; // timeout, sin red, IP no reconocida, etc. — nunca rompe el login por esto.
  } finally {
    clearTimeout(timer);
  }
}
