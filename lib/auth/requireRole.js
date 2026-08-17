import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { verifySession } from '@/lib/auth/session';
import { checkSessionRevoked } from '@/lib/auth/sessions';
import { ROLES } from '@/lib/permissions';
import { getActiveGrant, sweepExpiringGrants } from '@/lib/server/soporteTemporal';
import { getMantenimiento } from '@/lib/server/mantenimiento';

// Throttle del barrido de "se te acaba el tiempo" (ver sweepExpiringGrants
// en lib/server/soporteTemporal.js): esta app no tiene un worker en
// segundo plano, así que se aprovecha el propio tráfico de requireRole()
// como si fuera un cron, pero sin correr esa consulta extra en CADA
// request de CADA persona. Vive a nivel de módulo — en una instancia
// "tibia" (serverless reusada) alcanza para no repetirlo más de una vez
// por minuto.
let lastSweepAt = 0;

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
  if (session.sid && await checkSessionRevoked(session.sid)) {
    return { ok: false, response: NextResponse.json({ error: 'Sesión cerrada desde otro dispositivo.' }, { status: 401 }) };
  }

  const supabase = getSupabaseAdmin();
  const { data: dbUser, error } = await supabase
    .from('usuarios')
    .select('username, name, role')
    .eq('username', session.username.trim().toLowerCase())
    .maybeSingle();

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

  // Acceso temporal tipo Soporte (ver supabase/migrations/2026_soporte_temporal.sql
  // y lib/server/soporteTemporal.js): mientras dure, la persona ES Soporte
  // para TODO efecto de autorización — mismo criterio que un Soporte real,
  // sin necesidad de tocar ningún chequeo de rol existente en el resto de
  // la app. `role` en el objeto devuelto queda con el rol EFECTIVO;
  // `baseRole` guarda el real de la tabla `usuarios` para lo que sí debe
  // mirar el rol de verdad (ej. quién puede otorgar/revocar estos mismos
  // accesos — ver app/api/soporte-temporal/*, nunca a través de este rol
  // efectivo para evitar que un acceso temporal se auto-renueve o se lo
  // preste a un tercero).
  const grant = await getActiveGrant(supabase, dbUser.username);
  const effectiveRole = grant ? ROLES.SOPORTE : dbUser.role;

  // Se espera (await) a propósito, aunque el resultado no le importe a
  // esta request: en un entorno serverless una promesa sin esperar puede
  // quedar cortada apenas se manda la respuesta, así que "dispararla y
  // olvidarse" de verdad no garantiza que el barrido llegue a correr.
  if (Date.now() - lastSweepAt > 60_000) {
    lastSweepAt = Date.now();
    await sweepExpiringGrants(supabase);
  }

  // Modo mantenimiento (ver supabase/migrations/2026_modo_mantenimiento.sql):
  // mientras Soporte lo tenga prendido, NADIE que no sea Soporte usa el
  // sistema — se corta acá, en la guarda que atraviesan todas las API
  // routes, para que no dependa de que cada pantalla se acuerde de
  // chequearlo. `code: 'MANTENIMIENTO'` deja que el frontend distinga
  // este 503 de una caída real y muestre la pantalla de mantenimiento.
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

  // ROLES.SOPORTE pasa cualquier lista de roles permitidos, sin excepción
  // — es el único rol con acceso absoluto a todo el sistema (ver el
  // comentario en su definición, lib/permissions.js).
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
