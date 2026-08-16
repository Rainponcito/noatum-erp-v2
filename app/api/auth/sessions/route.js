import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { parseDispositivo } from '@/lib/auth/sessions';
import { bandera } from '@/lib/geoip';

// Lista las sesiones activas (revoked_at is null) de la cuenta que está
// pidiendo — nunca de otra: el filtro por username viene siempre de
// auth.user (resuelto en el servidor a partir de la cookie), jamás de un
// parámetro que mande el cliente. Pantalla "Sesiones" en Perfil.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  try {
    const baseQuery = () => auth.supabase
      .from('sesiones_activas')
      .eq('username', auth.user.username)
      .is('revoked_at', null)
      .order('last_active_at', { ascending: false });

    // Institución/ISP (2026_sesiones_activas_isp.sql) y ciudad/país
    // (2026_sesiones_activas_geo.sql) son migraciones aparte de la tabla
    // base (2026_sesiones_activas.sql), corridas a mano y por separado —
    // en cascada, del más completo al más básico, para que faltar SOLO
    // la última no tire abajo también las columnas de la anterior (un
    // select falla entero si CUALQUIER columna pedida no existe).
    let { data, error } = await baseQuery()
      .select('id, session_id, dispositivo, user_agent, ip, created_at, last_active_at, geo_ciudad, geo_region, geo_pais, geo_pais_codigo, geo_isp');
    let geoMigrated = true;
    if (error) {
      ({ data, error } = await baseQuery()
        .select('id, session_id, dispositivo, user_agent, ip, created_at, last_active_at, geo_ciudad, geo_region, geo_pais, geo_pais_codigo'));
    }
    if (error) {
      geoMigrated = false;
      ({ data, error } = await baseQuery()
        .select('id, session_id, dispositivo, user_agent, ip, created_at, last_active_at'));
    }

    // Tabla base todavía no migrada: se responde con lista vacía en vez
    // de un error — la pestaña "Sesiones" simplemente no tiene nada que
    // mostrar todavía, no es una falla de la cuenta del usuario.
    if (error) return NextResponse.json({ sessions: [], geoMigrated: false });

    const sessions = (data || []).map((row) => ({
      id: row.id,
      // Recalculado desde el user_agent guardado, no el texto fijo que
      // haya quedado en `dispositivo` al momento del login — así una
      // corrección al detector (ver parseDispositivo) se ve reflejada
      // también en sesiones viejas, sin tocar la base de datos.
      dispositivo: row.user_agent ? parseDispositivo(row.user_agent) : (row.dispositivo || 'Dispositivo desconocido'),
      ip: row.ip,
      ciudad: row.geo_ciudad || null,
      pais: row.geo_pais || null,
      bandera: bandera(row.geo_pais_codigo),
      institucion: row.geo_isp || null,
      createdAt: row.created_at,
      lastActiveAt: row.last_active_at,
      actual: row.session_id === auth.sid,
    }));

    return NextResponse.json({ sessions, geoMigrated });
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
