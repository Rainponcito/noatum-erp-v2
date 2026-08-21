import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { parseDispositivo } from '@/lib/auth/sessions';
import { bandera } from '@/lib/geoip';
import { ROLES } from '@/lib/permissions';

// sesiones activas de la cuenta que pide (auth.user, nunca un param del cliente)
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  try {
    // ojo: .select() antes que los filtros, .from() solo no tiene .eq()/.is()
    const baseQuery = (columnas) => auth.supabase
      .from('sesiones_activas')
      .select(columnas)
      .eq('username', auth.user.username)
      .is('revoked_at', null)
      .order('last_active_at', { ascending: false });

    // ISP y geo son migraciones aparte de la tabla base, aplicadas por separado.
    // se prueba en cascada del más completo al más básico porque un select
    // falla entero si falta cualquier columna pedida
    const esSoporte = auth.user.baseRole === ROLES.SOPORTE;

    let { data, error } = await baseQuery(
      'id, session_id, dispositivo, user_agent, ip, created_at, last_active_at, geo_ciudad, geo_region, geo_pais, geo_pais_codigo, geo_isp'
    );
    let geoMigrated = true;
    if (error) {
      ({ data, error } = await baseQuery(
        'id, session_id, dispositivo, user_agent, ip, created_at, last_active_at, geo_ciudad, geo_region, geo_pais, geo_pais_codigo'
      ));
    }
    if (error) {
      geoMigrated = false;
      ({ data, error } = await baseQuery('id, session_id, dispositivo, user_agent, ip, created_at, last_active_at'));
    }

    // lista vacía en vez de 500 si la tabla no está migrada. el mensaje real
    // del error solo se manda a Soporte, para poder diferenciar "tabla no
    // existe" de "cero filas" sin tener que mirar logs
    if (error) {
      return NextResponse.json({
        sessions: [],
        geoMigrated: false,
        ...(esSoporte ? { debug: { etapa: 'consulta de sesiones_activas', error: error.message } } : {}),
      });
    }

    // cero filas para esta cuenta puede ser normal (tabla recién migrada) o
    // señal de que el insert en createSignedSession está fallando. este conteo
    // sin filtro le dice a Soporte si el problema es general o de esta cuenta
    let debug;
    if (esSoporte && (data || []).length === 0) {
      try {
        const { count } = await auth.supabase.from('sesiones_activas').select('id', { count: 'exact', head: true });
        debug = { etapa: 'sin filas para esta cuenta', totalFilasEnTabla: count ?? null };
      } catch { /* best-effort */ }
    }

    const sessions = (data || []).map((row) => ({
      id: row.id,
      // se recalcula del user_agent, no del texto fijo guardado en `dispositivo`
      // (así una mejora a parseDispositivo aplica también a sesiones viejas)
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

    return NextResponse.json({ sessions, geoMigrated, ...(debug ? { debug } : {}) });
  } catch (err) {
    return serverError(err, 'No se pudieron cargar las sesiones activas.');
  }
}

// "Cerrar todas las demás sesiones", tipo Discord — deja la actual viva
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
