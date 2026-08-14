import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

const LIMIT = 150;

// Historial global de inicios de sesión: quién entró, desde qué IP y con
// qué dispositivo — sin filtrar por cuenta, a diferencia de
// /api/auth/users/[username]/sessions (esa es "sesiones de ESTA
// persona"; esta es "quién entró, en general"). Reutiliza la misma
// tabla sesiones_activas que ya se llena en cada login (ver
// lib/auth/sessions.js) — no hace falta ninguna migración nueva. Se
// listan también las sesiones ya cerradas (no solo revoked_at IS NULL):
// acá interesa el registro histórico de accesos, no solo quién sigue
// conectado ahora mismo.
export async function GET() {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;

  try {
    const { data: rows, error } = await auth.supabase
      .from('sesiones_activas')
      .select('id, username, dispositivo, ip, created_at, last_active_at, revoked_at')
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    // Tabla todavía no migrada en este ambiente: historial vacío, no un error.
    if (error) return NextResponse.json({ accesos: [] });

    const usernames = [...new Set((rows || []).map((r) => r.username))];
    const { data: users } = usernames.length
      ? await auth.supabase.from('usuarios').select('username, name, role, avatar').in('username', usernames)
      : { data: [] };
    const usersByUsername = new Map((users || []).map((u) => [u.username, u]));

    const accesos = (rows || []).map((r) => {
      const u = usersByUsername.get(r.username);
      return {
        id: r.id,
        username: r.username,
        name: u?.name || r.username,
        role: u?.role || null,
        avatar: u?.avatar || null,
        dispositivo: r.dispositivo || 'Dispositivo desconocido',
        ip: r.ip || null,
        createdAt: r.created_at,
        lastActiveAt: r.last_active_at,
        activa: !r.revoked_at,
      };
    });

    return NextResponse.json({ accesos });
  } catch (err) {
    return serverError(err, 'No se pudo cargar el historial de accesos.');
  }
}
