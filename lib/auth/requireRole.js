import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { verifySession } from '@/lib/auth/session';
import { checkSessionRevoked } from '@/lib/auth/sessions';
import { ROLES } from '@/lib/permissions';
import { getActiveGrant, sweepExpiringGrants } from '@/lib/server/soporteTemporal';
import { getMantenimiento } from '@/lib/server/mantenimiento';

// throttle de sweepExpiringGrants: no hay worker en background, así que se aprovecha
// el tráfico normal de requireRole como si fuera cron, máximo 1 vez por minuto
let lastSweepAt = 0;

// guarda de autorización para API routes: valida cookie de sesión (401) y, con
// allowedRoles, el rol real desde la tabla `usuarios` (403 si no corresponde).
//
//   const auth = await requireRole(['admin', 'preservacion']);
//   if (!auth.ok) return auth.response;
//   const { username, role } = auth.user;
//
// allowedRoles vacío/undefined = solo exige sesión válida, cualquier rol.
export async function requireRole(allowedRoles) {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('session_token')?.value;

  if (!sessionToken) {
    return { ok: false, response: NextResponse.json({ error: 'No autorizado: Sesión no iniciada' }, { status: 401 }) };
  }

  const session = verifySession(sessionToken);
  if (!session || !session.username) {
    return { ok: false, response: NextResponse.json({ error: 'No autorizado: Sesión inválida o expirada' }, { status: 401 }) };
  }

  // sid permite cerrar este dispositivo remotamente desde "Sesiones" en otro.
  // sesiones viejas sin sid (firmadas antes de esto) no se pueden validar, quedan sin tocar
  if (session.sid && await checkSessionRevoked(session.sid)) {
    return { ok: false, response: NextResponse.json({ error: 'Sesión cerrada desde otro dispositivo.' }, { status: 401 }) };
  }

  const supabase = getSupabaseAdmin();
  const { data: dbUser, error } = await supabase
    .from('usuarios')
    .select('username, name, role')
    .eq('username', session.username.trim().toLowerCase())
    .maybeSingle();

  // 503, no 401: una falla de Supabase no es "sesión inválida". Con 401 acá,
  // useAuth.js cerraba sesión sola ante un corte de red intermitente en la tablet.
  if (error) {
    return { ok: false, response: NextResponse.json({ error: 'No se pudo verificar la sesión, intentá de nuevo.' }, { status: 503 }) };
  }
  if (!dbUser) {
    return { ok: false, response: NextResponse.json({ error: 'No autorizado: Usuario no encontrado' }, { status: 401 }) };
  }

  // mientras dure el acceso temporal, la persona ES Soporte para toda autorización.
  // `role` queda con el rol efectivo; `baseRole` guarda el real — para cosas que
  // deben mirar el rol de verdad, como quién puede otorgar/revocar estos accesos
  // (nunca a través del rol efectivo, o un acceso temporal se auto-renovaría)
  const grant = await getActiveGrant(supabase, dbUser.username);
  const effectiveRole = grant ? ROLES.SOPORTE : dbUser.role;

  // await a propósito aunque no importe el resultado: en serverless, "fire and forget"
  // puede quedar cortado apenas se manda la respuesta
  if (Date.now() - lastSweepAt > 60_000) {
    lastSweepAt = Date.now();
    await sweepExpiringGrants(supabase);
  }

  // modo mantenimiento se corta acá (en la guarda de todas las API routes) para
  // que ninguna pantalla tenga que acordarse de chequearlo por su cuenta
  if (effectiveRole !== ROLES.SOPORTE) {
    const mant = await getMantenimiento(supabase);
    if (mant.activo) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: mant.mensaje || 'El sistema está en mantenimiento. Vuelve a intentar más tarde.', code: 'MANTENIMIENTO' },
          { status: 503 }
        ),
      };
    }
  }

  // Soporte pasa cualquier lista de roles, sin excepción — ver lib/permissions.js
  if (effectiveRole !== ROLES.SOPORTE && allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(effectiveRole)) {
    return { ok: false, response: NextResponse.json({ error: 'Acceso denegado: tu rol no tiene permiso para esta acción' }, { status: 403 }) };
  }

  return {
    ok: true,
    user: { ...dbUser, role: effectiveRole, baseRole: dbUser.role, tempGrantExpiraEn: grant?.expira_en || null },
    supabase,
    sid: session.sid || null,
  };
}
