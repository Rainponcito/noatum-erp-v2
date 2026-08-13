'use client';
import { scrypt } from 'scrypt-js';

// Verifica una contraseña contra un hash scrypt del formato
// "scrypt:salt:hashHex" (mismo formato que genera lib/auth/password.js
// en el servidor) — reimplementado acá con los mismos parámetros de
// Node (N=16384, r=8, p=1, 64 bytes) para que el resultado sea
// exactamente comparable. Se usa SOLO cuando no hay conexión: con
// conexión, la verificación real siempre la hace el servidor.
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
