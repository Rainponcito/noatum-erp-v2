import crypto from 'node:crypto';

// randomInt, no Math.random — uniforme en todo el rango, no sirve para seguridad si no
export function generarCodigoOtp() {
  return String(crypto.randomInt(0, 10000)).padStart(4, '0');
}

// lo único que el navegador guarda entre paso 1 (password) y paso 2 (código)
export function generarTokenOtp() {
  return crypto.randomBytes(24).toString('base64url');
}

// 4 dígitos corto a propósito (tipeo rápido en tablet); la seguridad viene del límite
// de intentos + expiración, no de ser difícil de adivinar — por eso alcanza sha256 simple
export function hashOtp(codigo) {
  return crypto.createHash('sha256').update(String(codigo)).digest('hex');
}

export function verificarHashOtp(codigo, hash) {
  const candidato = hashOtp(codigo);
  const a = Buffer.from(candidato, 'hex');
  const b = Buffer.from(String(hash || ''), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// sin uso mientras el canal es correo (enmascararEmail) — queda por si se retoma WhatsApp
export function enmascararTelefono(numero) {
  const limpio = String(numero || '').replace(/[^\d+]/g, '');
  if (limpio.length < 6) return '••••';
  const inicio = limpio.slice(0, 3);
  const fin = limpio.slice(-4);
  return `${inicio} •••• ${fin}`;
}

export function enmascararEmail(email) {
  const limpio = String(email || '');
  const [usuario, dominio] = limpio.split('@');
  if (!usuario || !dominio) return '••••';
  const visible = usuario.slice(0, Math.min(2, usuario.length));
  return `${visible}${'•'.repeat(Math.max(4, usuario.length - visible.length))}@${dominio}`;
}
