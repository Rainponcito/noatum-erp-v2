import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { verifySession } from '@/lib/auth/session';
import { checkSessionRevoked } from '@/lib/auth/sessions';
import { ROLES } from '@/lib/permissions';

// Guarda de autorización reutilizable para API routes: verifica la cookie
// de sesión (401 si falta o es inválida) y, si se pasa `allowedRoles`,
// valida el rol del usuario contra la tabla `usuarios` — la fuente de
// verdad real, nunca el rol que el cliente diga tener (403 si no
// corresponde). Uso:
//
//   const auth = await requireRole(['admin', 'preservacion']);
//   if (!auth.ok) return auth.response;
//   const { username, role } = auth.user;
//
// Pasar `allowedRoles` vacío o undefined para exigir solo sesión válida
// (cualquier rol autenticado), sin restringir por rol.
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

  // Sesiones firmadas desde login/switch/oauth-sync traen `sid` — permite
  // que la persona cierre ESTE dispositivo remotamente desde "Sesiones" en
  // otro. Sesiones sin `sid` (firmadas antes de esta función existir)
  // simplemente no se pueden validar contra la tabla y quedan sin tocar.
  //
  // checkSessionRevoked() y la consulta a `usuarios` son independientes
  // entre sí (una mira sesiones_activas, la otra usuarios) — antes se
  // esperaban en serie, sumando dos viajes a la base uno atrás del otro
  // en CADA request autenticado de toda la app (esto corre en /api/items,
  // /api/movimientos, y todos los demás). En paralelo, ambas tardan lo
  // que tarda la más lenta, no la suma de las dos.
  const supabase = getSupabaseAdmin();
  const [revoked, { data: dbUser, error }] = await Promise.all([
    session.sid ? checkSessionRevoked(session.sid) : Promise.resolve(false),
    supabase
      .from('usuarios')
      .select('username, name, role')
      .eq('username', session.username.trim().toLowerCase())
      .maybeSingle(),
  ]);
  if (revoked) {
    return { ok: false, response: NextResponse.json({ error: 'Sesión cerrada desde otro dispositivo.' }, { status: 401 }) };
  }

  // Una falla real de Supabase (timeout, DB caída) NO es lo mismo que "esta
  // sesión no es válida" — devolverla como 401 hacía que useAuth.js
  // (que revalida la sesión en segundo plano al volver a la pestaña)
  // cerrara sesión sola ante un simple corte de conectividad intermitente
  // (típico en una tablet de bodega), sin que nadie cerrara sesión a
  // propósito. 503 dice "no se pudo verificar ahora", 401 solo se
  // reserva para cuando de verdad no hay usuario con ese username.
  if (error) {
    return { ok: false, response: NextResponse.json({ error: 'No se pudo verificar la sesión, intentá de nuevo.' }, { status: 503 }) };
  }
  if (!dbUser) {
    return { ok: false, response: NextResponse.json({ error: 'No autorizado: Usuario no encontrado' }, { status: 401 }) };
  }

  // ROLES.SOPORTE pasa cualquier lista de roles permitidos, sin excepción
  // — es el único rol con acceso absoluto a todo el sistema (ver el
  // comentario en su definición, lib/permissions.js).
  if (dbUser.role !== ROLES.SOPORTE && allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(dbUser.role)) {
    return { ok: false, response: NextResponse.json({ error: 'Acceso denegado: tu rol no tiene permiso para esta acción' }, { status: 403 }) };
  }

  return { ok: true, user: dbUser, supabase, sid: session.sid || null };
}
