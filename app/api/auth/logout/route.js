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
    // Cerrar sesión exige contraseña la próxima vez (se marca como usada
    // hace mucho, así que canSwitchInstantly da false de inmediato) pero
    // la cuenta sigue en la lista de "recientes" — si se borrara del
    // todo, el flujo normal login → cerrar sesión → login con otra
    // cuenta dejaría la lista siempre vacía.
    if (session?.username) {
      markLoggedOut(cookieStore, session.username);
    }
    // Best-effort: que la fila en "Sesiones" deje de figurar como activa
    // apenas la propia persona cierra sesión desde este mismo dispositivo.
    if (session?.sid) {
      await revokeSessionById(session.sid);
    }
    cookieStore.delete('session_token');
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err);
  }
}
