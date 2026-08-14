import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { parseDispositivo } from '@/lib/auth/sessions';

// Lista las sesiones activas (revoked_at is null) de la cuenta que está
// pidiendo — nunca de otra: el filtro por username viene siempre de
// auth.user (resuelto en el servidor a partir de la cookie), jamás de un
// parámetro que mande el cliente. Pantalla "Sesiones" en Perfil.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  try {
    const { data, error } = await auth.supabase
      .from('sesiones_activas')
      .select('id, session_id, dispositivo, user_agent, ip, created_at, last_active_at')
      .eq('username', auth.user.username)
      .is('revoked_at', null)
      .order('last_active_at', { ascending: false });

    // Tabla todavía no migrada: se responde con lista vacía en vez de un
    // error — la pestaña "Sesiones" simplemente no tiene nada que mostrar
    // todavía, no es una falla de la cuenta del usuario.
    if (error) return NextResponse.json({ sessions: [] });

    const sessions = (data || []).map((row) => ({
      id: row.id,
      // Recalculado desde el user_agent guardado, no el texto fijo que
      // haya quedado en `dispositivo` al momento del login — así una
      // corrección al detector (ver parseDispositivo) se ve reflejada
      // también en sesiones viejas, sin tocar la base de datos.
      dispositivo: row.user_agent ? parseDispositivo(row.user_agent) : (row.dispositivo || 'Dispositivo desconocido'),
      ip: row.ip,
      createdAt: row.created_at,
      lastActiveAt: row.last_active_at,
      actual: row.session_id === auth.sid,
    }));

    return NextResponse.json({ sessions });
  } catch (err) {
    return serverError(err, 'No se pudieron cargar las sesiones activas.');
  }
}

// Cierra todas las sesiones de esta cuenta EXCEPTO la actual — "Cerrar
// todas las demás sesiones", igual que el botón equivalente en Discord.
export async function DELETE() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  try {
    let query = auth.supabase
      .from('sesiones_activas')
      .update({ revoked_at: new Date().toISOString() })
      .eq('username', auth.user.username)
      .is('revoked_at', null);

    if (auth.sid) query = query.neq('session_id', auth.sid);

    const { error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudieron cerrar las otras sesiones.');
  }
}
