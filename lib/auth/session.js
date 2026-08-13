import crypto from 'node:crypto';

// Secreto dedicado para firmar tokens de sesión. Antes reutilizaba
// SUPABASE_SERVICE_ROLE_KEY (la clave que bypassa RLS y da acceso total
// a la base de datos) — reusar un secreto tan sensible para otra cosa
// hace que filtrar CUALQUIERA de los dos comprometa ambos a la vez. Cae
// de vuelta a la service role key solo para no invalidar sesiones
// existentes en el momento del despliegue de este cambio; agregá
// SESSION_SECRET en las variables de entorno (ver .env.example) para
// separarlos del todo — desde ese momento cambiar uno no afecta al otro.
// Se calcula recién al firmar/verificar (no al importar el módulo) para
// no romper el build si la variable no está seteada en ese momento.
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

  // Comparación a tiempo constante — comparar con `!==` filtra por
  // temporización cuántos caracteres del hash coinciden, en teoría
  // suficiente para reconstruir la firma esperada byte a byte.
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
