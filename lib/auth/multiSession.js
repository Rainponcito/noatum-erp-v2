// cuentas usadas recientemente en este navegador, para "Cambiar de usuario" en Perfil.
// cookie httpOnly aparte de session_token, guarda solo { username, lastActiveAt } —
// el token no se duplica, se recalcula con signSession cuando hace falta.
// la cookie dura 30 días pero el cambio instantáneo (sin password) solo vale
// dentro de SWITCH_WINDOW_MS; pasado eso hay que reescribir la contraseña
const COOKIE_NAME = 'multi_sessions';
const MAX_ACCOUNTS = 5;
export const SWITCH_WINDOW_MS = 8 * 60 * 60 * 1000; // 8 horas

function readEntries(cookieStore) {
  const raw = cookieStore.get(COOKIE_NAME)?.value;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e) => e && typeof e.username === 'string' && typeof e.lastActiveAt === 'string');
  } catch {
    return [];
  }
}

function writeEntries(cookieStore, entries) {
  cookieStore.set(COOKIE_NAME, JSON.stringify(entries), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function getKnownSessions(cookieStore) {
  return readEntries(cookieStore);
}

export function touchKnownSession(cookieStore, username) {
  const entries = readEntries(cookieStore).filter((e) => e.username !== username);
  entries.push({ username, lastActiveAt: new Date().toISOString() });
  entries.sort((a, b) => new Date(b.lastActiveAt) - new Date(a.lastActiveAt));
  writeEntries(cookieStore, entries.slice(0, MAX_ACCOUNTS));
}

// a propósito NO borra de la lista de "recientes" al cerrar sesión (si no, login ->
// logout -> login con otra cuenta la dejaría siempre vacía). marca como "usada hace
// mucho" para forzar contraseña de nuevo, sin atajo silencioso.
export function markLoggedOut(cookieStore, username) {
  const entries = readEntries(cookieStore);
  const idx = entries.findIndex((e) => e.username === username);
  if (idx === -1) return;
  entries[idx] = { username, lastActiveAt: new Date(0).toISOString() };
  writeEntries(cookieStore, entries);
}
