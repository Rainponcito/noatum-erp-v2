'use client';
import { scrypt } from 'scrypt-js';

// verifica contra hash "scrypt:salt:hashHex" (mismo formato de lib/auth/password.js).
// mismos parámetros que Node para que dé igual. solo se usa sin conexión.
const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPasswordOffline(password, storedHash) {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;

  const passwordBytes = new TextEncoder().encode(String(password));
  const saltBytes = new TextEncoder().encode(salt);
  const derived = await scrypt(passwordBytes, saltBytes, N, R, P, KEYLEN);
  return bytesToHex(derived) === hashHex;
}
