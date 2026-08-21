import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createSignedSession } from '@/lib/auth/sessions';
import { touchKnownSession } from '@/lib/auth/multiSession';

// paso final común a ambos caminos de login (solo password, o password + OTP).
// la cookie de sesión se emite recién acá, nunca antes
export async function finalizarLogin(user, passwordHash, request) {
  const sessionToken = await createSignedSession({ username: user.username, request });

  const cookieStore = await cookies();
  cookieStore.set('session_token', sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    // 30 días fijo, sin checkbox de "recordarme" — en tablets de bodega el SO mata
    // la app seguido, y sin maxAge quedaba "logueado" en localStorage pero sin cookie
    maxAge: 60 * 60 * 24 * 30,
  });
  touchKnownSession(cookieStore, user.username);

  return NextResponse.json({
    success: true,
    user: { username: user.username, name: user.name, role: user.role, avatar: user.avatar },
    // hash scrypt, no la contraseña — para login offline en este dispositivo (offlineVerify.js)
    offlinePasswordHash: passwordHash,
  });
}
