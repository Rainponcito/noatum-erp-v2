import { scryptSync, randomBytes, timingSafeEqual } from 'crypto';

// migración en caliente de contraseñas: verifyPassword acepta texto plano legado
// también, y quien llama debe re-guardar el hash cuando matcheó contra un legado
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
