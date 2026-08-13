import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createSignedSession } from '@/lib/auth/sessions';
import { touchKnownSession } from '@/lib/auth/multiSession';

// Último paso, común a ambos caminos de login: contraseña sola (cuando
// el usuario todavía no tiene WhatsApp cargado) y contraseña + código
// verificado (app/api/auth/verify-otp). Crea la sesión real recién acá
// — nunca antes de este punto se emite una cookie de sesión.
export async function finalizarLogin(user, passwordHash, request) {
  const sessionToken = await createSignedSession({ username: user.username, request });

  const cookieStore = await cookies();
  cookieStore.set('session_token', sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    // Sesión siempre persistente (30 días): nunca hubo un checkbox de
    // "recordarme" en el login, así que sin maxAge el navegador borraba
    // la cookie al cerrar el proceso — en una tablet de bodega eso pasa
    // seguido (el SO mata la app en segundo plano), dejando a alguien
    // "logueado" en localStorage pero sin sesión real, justo al perder
    // la señal, cuando no hay forma de volver a autenticarse.
    maxAge: 60 * 60 * 24 * 30,
  });
  touchKnownSession(cookieStore, user.username);

  return NextResponse.json({
    success: true,
    user: { username: user.username, name: user.name, role: user.role, avatar: user.avatar },
    // Hash scrypt (nunca la contraseña en texto plano) para que este
    // dispositivo pueda validar un futuro login SIN conexión — ver
    // lib/auth/offlineVerify.js y authService.js. Solo viaja acá, adentro
    // de la respuesta de un login que ya se verificó por completo
    // (contraseña, y código de WhatsApp si correspondía).
    offlinePasswordHash: passwordHash,
  });
}
