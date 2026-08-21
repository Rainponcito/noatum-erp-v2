import crypto from 'node:crypto';

// ojo: si falta SESSION_SECRET cae a SUPABASE_SERVICE_ROLE_KEY (compat con sesiones
// viejas) — pero eso mezcla un secreto de sesión con la key que bypassa RLS entera,
// conviene setear SESSION_SECRET aparte en .env. se calcula al firmar, no al importar,
// para no romper el build si todavía no está seteada.
function getSecret() {
  const secret = process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('Falta SESSION_SECRET (o SUPABASE_SERVICE_ROLE_KEY) en las variables de entorno — no se pueden firmar sesiones sin un secreto.');
  }
  return secret;
}

/**
 * Firma un objeto de sesión usando HMAC-SHA256.
 *
 * @param {object} payload - datos de la sesión, ej. { username: 'admin' }
 * @returns {string} token de sesión firmado en formato base64.firma
 */
export function signSession(payload) {
  const data = JSON.stringify(payload);
  const hmac = crypto.createHmac('sha256', getSecret()).update(data).digest('hex');
  const dataB64 = Buffer.from(data).toString('base64');
  return `${dataB64}.${hmac}`;
}

/**
 * Verifica la firma del token de sesión y retorna los datos decodificados.
 *
 * @param {string} token - token firmado
 * @returns {object|null} datos decodificados o null si la firma es inválida
 */
export function verifySession(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [dataB64, hmac] = parts;
  const data = Buffer.from(dataB64, 'base64').toString('ascii');
  const expectedHmac = crypto.createHmac('sha256', getSecret()).update(data).digest('hex');

  // timingSafeEqual, no !== -- con !== se puede reconstruir la firma por timing
  const hmacBuf = Buffer.from(hmac, 'hex');
  const expectedBuf = Buffer.from(expectedHmac, 'hex');
  if (hmacBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(hmacBuf, expectedBuf)) {
    return null; // Firma inválida
  }

  try {
    return JSON.parse(data);
  } catch (err) {
    return null;
  }
}
