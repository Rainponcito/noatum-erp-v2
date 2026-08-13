import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { createSignedSession } from '@/lib/auth/sessions';
import { getKnownSessions, touchKnownSession, SWITCH_WINDOW_MS } from '@/lib/auth/multiSession';
import { serverError } from '@/lib/apiError';

// Cambia la sesión activa a otra cuenta ya usada en este navegador, sin
// pedir contraseña — solo si esa cuenta se usó hace menos de
// SWITCH_WINDOW_MS (ver lib/auth/multiSession.js). Pasado ese plazo,
// aunque la cuenta siga en la lista de "recientes", hay que volver a
// iniciar sesión con contraseña (requiresPassword: true).
export async function POST(req) {
  try {
    const { username } = await req.json();
    if (!username) {
      return NextResponse.json({ error: 'Falta indicar la cuenta a la que cambiar.' }, { status: 400 });
    }
    const cleanUsername = String(username).trim().toLowerCase();

    const cookieStore = await cookies();
    const entry = getKnownSessions(cookieStore).find((e) => e.username === cleanUsername);
    if (!entry || Date.now() - new Date(entry.lastActiveAt).getTime() >= SWITCH_WINDOW_MS) {
      return NextResponse.json(
        { error: 'Esa sesión ya venció, ingresa tu contraseña para continuar.', requiresPassword: true },
        { status: 401 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: dbUser, error } = await supabase
      .from('usuarios')
      .select('username, name, role, avatar')
      .eq('username', cleanUsername)
      .maybeSingle();
    if (error) throw error;
    if (!dbUser) {
      return NextResponse.json({ error: 'Esa cuenta ya no existe.', requiresPassword: true }, { status: 401 });
    }

    const sessionToken = await createSignedSession({ username: dbUser.username, request: req });
    cookieStore.set('session_token', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });
    touchKnownSession(cookieStore, dbUser.username);

    return NextResponse.json({ success: true, user: dbUser });
  } catch (err) {
    return serverError(err, 'No se pudo cambiar de usuario.');
  }
}
