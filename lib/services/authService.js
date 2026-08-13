import { verifyPasswordOffline } from '@/lib/auth/offlineVerify';

const OFFLINE_CREDS_KEY = 'noatum_erp_offline_creds';

// Credenciales cacheadas por dispositivo para poder loguearse SIN
// conexión — nunca la contraseña real, solo el hash scrypt que ya
// devuelve el servidor tras un login exitoso (mismo hash que se guarda
// en la base). Separado de la sesión activa a propósito: si la sesión
// se cierra o se limpia, esto sigue disponible para volver a entrar
// offline sin pedir señal — se borra solo con "Olvidar en este
// dispositivo" (logout explícito).
function readOfflineCreds() {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_CREDS_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeOfflineCreds(creds) {
  if (typeof window !== 'undefined') {
    localStorage.setItem(OFFLINE_CREDS_KEY, JSON.stringify(creds));
  }
}

export const authService = {
  getStoredSession() {
    if (typeof window === 'undefined') return null;
    const stored = localStorage.getItem('noatum_erp_user');
    if (!stored) return null;
    try {
      return JSON.parse(stored);
    } catch (e) {
      return null;
    }
  },
  storeSession(user) {
    if (typeof window !== 'undefined') {
      localStorage.setItem('noatum_erp_user', JSON.stringify(user));
    }
  },
  clearSession() {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('noatum_erp_user');
    }
  },
  // Borra la credencial offline de un usuario puntual (no las de otras
  // cuentas que también hayan usado este dispositivo) — para un
  // dispositivo perdido/dado de baja, no para el logout normal: cerrar
  // sesión NO debe impedir volver a entrar offline la próxima vez.
  forgetOfflineCredential(username) {
    const cleanUsername = String(username || '').trim().toLowerCase();
    const creds = readOfflineCreds();
    delete creds[cleanUsername];
    writeOfflineCreds(creds);
  },
  async logout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    this.clearSession();
  },
  async login(username, password) {
    const cleanUsername = String(username).trim().toLowerCase();
    let res;
    try {
      res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
    } catch (networkErr) {
      // Sin conexión de verdad (no un 401/500 del servidor): probar
      // contra la credencial cacheada de un login anterior en este
      // dispositivo, si existe.
      return this.loginOffline(cleanUsername, password);
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Credenciales inválidas o error de red');
    }

    const data = await res.json();
    // Si requiere código de WhatsApp (data.requiresOtp), todavía no hay
    // sesión ni hash offline que cachear — eso pasa recién en
    // verifyOtp(), cuando el código se confirma.
    if (data.offlinePasswordHash) {
      const creds = readOfflineCreds();
      creds[cleanUsername] = { hash: data.offlinePasswordHash, user: data.user };
      writeOfflineCreds(creds);
    }
    return data;
  },
  // Paso 2 del login: confirma el código de 4 dígitos mandado por
  // WhatsApp — recién acá queda la sesión real creada (ver
  // app/api/auth/verify-otp/route.js) y se cachea el hash offline, igual
  // que hace login() para un login sin segundo paso.
  async verifyOtp(token, codigo) {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, codigo }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo verificar el código.');
    }
    if (data.offlinePasswordHash && data.user?.username) {
      const creds = readOfflineCreds();
      creds[data.user.username] = { hash: data.offlinePasswordHash, user: data.user };
      writeOfflineCreds(creds);
    }
    return data;
  },
  async resendOtp(token) {
    const res = await fetch('/api/auth/resend-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo reenviar el código.');
    }
    return data;
  },
  async loginOffline(cleanUsername, password) {
    const creds = readOfflineCreds();
    const entry = creds[cleanUsername];
    if (!entry) {
      throw new Error('No hay conexión y este usuario nunca inició sesión antes en este dispositivo.');
    }
    const valid = await verifyPasswordOffline(password, entry.hash);
    if (!valid) {
      throw new Error('Usuario o contraseña incorrectos.');
    }
    return { success: true, user: entry.user, offline: true };
  },
};
