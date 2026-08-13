// Registro de cuentas usadas recientemente en este navegador, para el
// selector "Cambiar de usuario" de Perfil. Vive en una cookie httpOnly
// aparte (`multi_sessions`) — separada de `session_token` (la sesión
// activa) — y solo guarda `{ username, lastActiveAt }`: el token en sí
// nunca se almacena por duplicado, se puede recalcular en cualquier
// momento con signSession({ username }) porque es la misma firma
// determinística que ya usa el resto de la app.
//
// La cookie en sí dura 30 días (para que la cuenta siga apareciendo en
// la lista), pero el cambio INSTANTÁNEO (sin contraseña) solo se permite
// dentro de SWITCH_WINDOW_MS desde el último uso — pasado ese plazo hay
// que volver a escribir la contraseña, aunque la cuenta siga en la lista.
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

// Cerrar sesión de una cuenta: a propósito NO se borra de la lista de
// "recientes" (si se borrara, el flujo normal login → cerrar sesión →
// login con otra cuenta dejaría la lista siempre vacía, sin ninguna
// utilidad). En cambio se marca como "usada hace mucho" para que
// canSwitchInstantly dé false de inmediato — la cuenta sigue visible
// con foto y nombre, pero cerrar sesión sigue exigiendo contraseña para
// volver a entrar, no queda ningún atajo silencioso.
export function markLoggedOut(cookieStore, username) {
  const entries = readEntries(cookieStore);
  const idx = entries.findIndex((e) => e.username === username);
  if (idx === -1) return;
  entries[idx] = { username, lastActiveAt: new Date(0).toISOString() };
  writeEntries(cookieStore, entries);
}
