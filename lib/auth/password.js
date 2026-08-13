import { scryptSync, randomBytes, timingSafeEqual } from 'crypto';

// Hash de contraseñas sin dependencias nuevas (scrypt viene en Node). Antes
// las contraseñas se guardaban en texto plano en `usuarios.password` — este
// módulo migra en caliente: verifyPassword() sigue aceptando el valor plano
// legado (para no bloquear a nadie), y quien llama debe volver a guardar el
// hash cuando la verificación fue contra un valor legado (ver login/route.js).
const KEYLEN = 64;

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(password), salt, KEYLEN).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function isHashed(stored) {
  return typeof stored === 'string' && stored.startsWith('scrypt:');
}

export function verifyPassword(password, stored) {
  if (!stored) return false;
  if (!isHashed(stored)) {
    // Contraseña legado en texto plano, todavía no migrada.
    return stored === password;
  }
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  const hash = scryptSync(String(password), salt, KEYLEN);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (storedBuf.length !== hash.length) return false;
  return timingSafeEqual(hash, storedBuf);
}
