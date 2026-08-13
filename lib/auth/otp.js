import crypto from 'node:crypto';

// Código de 4 dígitos con el generador criptográfico de Node (no
// Math.random, que no es apto para nada relacionado a seguridad) —
// nunca "0000"-"0999" con más chance que el resto: randomInt es uniforme
// en todo el rango.
export function generarCodigoOtp() {
  return String(crypto.randomInt(0, 10000)).padStart(4, '0');
}

// Token opaco que identifica el intento de login en curso — es lo único
// que el navegador guarda entre el paso 1 (contraseña) y el paso 2
// (código), nunca el código ni el username en claro.
export function generarTokenOtp() {
  return crypto.randomBytes(24).toString('base64url');
}

// El código de 4 dígitos es corto a propósito (para poder tipearlo
// rápido en una tablet de bodega) — su seguridad real no viene de ser
// "difícil de adivinar" sino del límite de intentos + la expiración
// corta, así que alcanza con un hash simple (no hace falta scrypt con
// costo alto como las contraseñas, que si necesitan resistir un ataque
// offline contra la base completa).
export function hashOtp(codigo) {
  return crypto.createHash('sha256').update(String(codigo)).digest('hex');
}

export function verificarHashOtp(codigo, hash) {
  const candidato = hashOtp(codigo);
  const a = Buffer.from(candidato, 'hex');
  const b = Buffer.from(String(hash || ''), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Enmascara un número de WhatsApp para mostrarlo en pantalla sin revelar
// el número completo (ej. "+56912345678" -> "+56 9 •••• 5678"). Sin uso
// mientras el canal del código es el correo (ver enmascararEmail) — se
// deja para retomar WhatsApp más adelante sin tener que reescribirla.
export function enmascararTelefono(numero) {
  const limpio = String(numero || '').replace(/[^\d+]/g, '');
  if (limpio.length < 6) return '••••';
  const inicio = limpio.slice(0, 3);
  const fin = limpio.slice(-4);
  return `${inicio} •••• ${fin}`;
}

// Enmascara un correo para mostrarlo en pantalla sin revelar la casilla
// completa (ej. "juan.perez@noatum.com" -> "ju••••••@noatum.com").
export function enmascararEmail(email) {
  const limpio = String(email || '');
  const [usuario, dominio] = limpio.split('@');
  if (!usuario || !dominio) return '••••';
  const visible = usuario.slice(0, Math.min(2, usuario.length));
  return `${visible}${'•'.repeat(Math.max(4, usuario.length - visible.length))}@${dominio}`;
}
