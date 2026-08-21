import { verifyPasswordOffline } from '@/lib/auth/offlineVerify';

const OFFLINE_CREDS_KEY = 'noatum_erp_offline_creds';

// credenciales cacheadas para login offline — solo el hash scrypt, nunca la contraseña.
// independiente de la sesión: cerrar sesión no borra esto, solo "Olvidar en este dispositivo"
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
  // borra la credencial offline de un usuario puntual, no toca las de otras cuentas
  // del mismo dispositivo. Es para dispositivo perdido, no para logout normal.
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
      // fetch tiró (sin conexión real, no un 401/500) -> probar offline
      return this.loginOffline(cleanUsername, password);
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Credenciales inválidas o error de red');
    }

    const data = await res.json();
    // si requiere OTP todavía no hay sesión, eso pasa en verifyOtp()
    if (data.offlinePasswordHash) {
      const creds = readOfflineCreds();
      creds[cleanUsername] = { hash: data.offlinePasswordHash, user: data.user };
      writeOfflineCreds(creds);
    }
    return data;
  },
  // paso 2: confirma el código de WhatsApp, acá se crea la sesión real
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
