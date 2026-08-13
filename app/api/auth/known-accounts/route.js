import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { verifySession } from '@/lib/auth/session';
import { getKnownSessions, SWITCH_WINDOW_MS } from '@/lib/auth/multiSession';
import { serverError } from '@/lib/apiError';

// Cuentas usadas recientemente en este navegador (para "Cambiar de
// usuario" en Perfil), excluyendo la que ya está activa. Nunca expone
// tokens — solo los datos que ya se muestran en la UI (nombre, rol,
// avatar) y si el cambio puede ser instantáneo o va a pedir contraseña.
export async function GET() {
  try {
    const cookieStore = await cookies();
    const currentToken = cookieStore.get('session_token')?.value;
    const currentSession = currentToken ? verifySession(currentToken) : null;
    const currentUsername = currentSession?.username || null;

    const entries = getKnownSessions(cookieStore).filter((e) => e.username !== currentUsername);
    if (entries.length === 0) {
      return NextResponse.json({ accounts: [] });
    }

    const supabase = getSupabaseAdmin();
    const { data: users, error } = await supabase
      .from('usuarios')
      .select('username, name, role, avatar')
      .in('username', entries.map((e) => e.username));
    if (error) throw error;

    const now = Date.now();
    const accounts = entries
      .map((entry) => {
        const dbUser = users.find((u) => u.username === entry.username);
        if (!dbUser) return null;
        return {
          username: dbUser.username,
          name: dbUser.name,
          role: dbUser.role,
          avatar: dbUser.avatar,
          canSwitchInstantly: now - new Date(entry.lastActiveAt).getTime() < SWITCH_WINDOW_MS,
        };
      })
      .filter(Boolean);

    return NextResponse.json({ accounts });
  } catch (err) {
    return serverError(err, 'No se pudieron obtener las cuentas recientes.');
  }
}
