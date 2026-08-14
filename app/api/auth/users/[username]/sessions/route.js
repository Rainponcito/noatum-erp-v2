import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { parseDispositivo } from '@/lib/auth/sessions';

// Ver y cerrar remotamente las sesiones de CUALQUIER usuario — exclusivo
// de Soporte (Admin ya no entra acá, a propósito). Reutiliza la misma
// tabla `sesiones_activas` que ya alimenta la pestaña "Sesiones" del
// propio Perfil, pero acá el filtro por username viene del parámetro de
// ruta (cualquier cuenta), no de auth.user, porque quien pregunta está
// gestionando a otra persona.
export async function GET(request, { params }) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;

  try {
    const { username } = await params;
    const cleanUsername = String(username || '').trim().toLowerCase();
    if (!cleanUsername) {
      return NextResponse.json({ error: 'El nombre de usuario es obligatorio' }, { status: 400 });
    }

    const { data, error } = await auth.supabase
      .from('sesiones_activas')
      .select('id, session_id, dispositivo, user_agent, ip, created_at, last_active_at')
      .eq('username', cleanUsername)
      .is('revoked_at', null)
      .order('last_active_at', { ascending: false });

    // Tabla todavía no migrada: lista vacía, no un error.
    if (error) return NextResponse.json({ sessions: [] });

    const sessions = (data || []).map((row) => ({
      id: row.id,
      dispositivo: row.user_agent ? parseDispositivo(row.user_agent) : (row.dispositivo || 'Dispositivo desconocido'),
      ip: row.ip,
      createdAt: row.created_at,
      lastActiveAt: row.last_active_at,
    }));

    return NextResponse.json({ sessions });
  } catch (err) {
    return serverError(err, 'No se pudieron cargar las sesiones de ese usuario.');
  }
}

// Cierra sesión(es) de ese usuario: con ?id=<fila> cierra solo esa, sin
// parámetro cierra todas las activas ("Cerrar todas las sesiones" desde
// Administración, útil ante un dispositivo perdido o robado).
export async function DELETE(request, { params }) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;

  try {
    const { username } = await params;
    const cleanUsername = String(username || '').trim().toLowerCase();
    if (!cleanUsername) {
      return NextResponse.json({ error: 'El nombre de usuario es obligatorio' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    let query = auth.supabase
      .from('sesiones_activas')
      .update({ revoked_at: new Date().toISOString() })
      .eq('username', cleanUsername)
      .is('revoked_at', null);

    if (id) query = query.eq('id', id);

    const { data, error } = await query.select('id');
    if (error) throw error;

    if (id && (!data || data.length === 0)) {
      return NextResponse.json({ error: 'Esa sesión no existe o ya estaba cerrada.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, closed: data?.length || 0 });
  } catch (err) {
    return serverError(err, 'No se pudo cerrar la(s) sesión(es) de ese usuario.');
  }
}
