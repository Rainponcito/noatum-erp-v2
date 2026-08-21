import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { cookies } from 'next/headers';
import { verifySession } from '@/lib/auth/session';
import { markLoggedOut } from '@/lib/auth/multiSession';
import { revokeSessionById } from '@/lib/auth/sessions';

export async function POST() {
  try {
    const cookieStore = await cookies();
    const currentToken = cookieStore.get('session_token')?.value;
    const session = currentToken ? verifySession(currentToken) : null;
    // no borra la cuenta de "recientes", solo fuerza pedir contraseña de nuevo
    // (si se borrara, login -> logout -> login con otra cuenta dejaría la lista vacía)
    if (session?.username) {
      markLoggedOut(cookieStore, session.username);
    }
    // best-effort, que la fila deje de figurar como activa en "Sesiones"
    if (session?.sid) {
      await revokeSessionById(session.sid);
    }
    cookieStore.delete('session_token');
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err);
  }
}
