import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { parseDispositivo } from '@/lib/auth/sessions';
import { bandera } from '@/lib/geoip';

const LIMIT = 150;

// Historial global de inicios de sesión: quién entró, desde qué IP y con
// qué dispositivo — sin filtrar por cuenta, a diferencia de
// /api/auth/users/[username]/sessions (esa es "sesiones de ESTA
// persona"; esta es "quién entró, en general"). Reutiliza la misma
// tabla sesiones_activas que ya se llena en cada login (ver
// lib/auth/sessions.js). Se listan también las sesiones ya cerradas (no
// solo revoked_at IS NULL): acá interesa el registro histórico de
// accesos, no solo quién sigue conectado ahora mismo.
export async function GET() {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;

  try {
    const baseQuery = () => auth.supabase
      .from('sesiones_activas')
      .order('created_at', { ascending: false })
      .limit(LIMIT);

    // Ciudad/país (ver 2026_sesiones_activas_geo.sql) es una migración
    // aparte de la tabla base — si todavía no se corrió, se cae de
    // vuelta a la consulta sin esas 3 columnas en vez de mostrar el
    // historial completo vacío.
    let { data: rows, error } = await baseQuery()
      .select('id, username, dispositivo, user_agent, ip, created_at, last_active_at, revoked_at, geo_ciudad, geo_region, geo_pais, geo_pais_codigo');
    let geoMigrated = true;
    if (error) {
      geoMigrated = false;
      ({ data: rows, error } = await baseQuery()
        .select('id, username, dispositivo, user_agent, ip, created_at, last_active_at, revoked_at'));
    }
    // Tabla base todavía no migrada en este ambiente: historial vacío, no un error.
    if (error) return NextResponse.json({ accesos: [], geoMigrated: false });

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
        dispositivo: r.user_agent ? parseDispositivo(r.user_agent) : (r.dispositivo || 'Dispositivo desconocido'),
        ip: r.ip || null,
        ciudad: r.geo_ciudad || null,
        region: r.geo_region || null,
        pais: r.geo_pais || null,
        bandera: bandera(r.geo_pais_codigo),
        createdAt: r.created_at,
        lastActiveAt: r.last_active_at,
        activa: !r.revoked_at,
      };
    });

    return NextResponse.json({ accesos, geoMigrated });
  } catch (err) {
    return serverError(err, 'No se pudo cargar el historial de accesos.');
  }
}
