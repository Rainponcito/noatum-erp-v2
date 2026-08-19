import { ROLES } from '@/lib/permissions';
import { sendPushNotification } from '@/lib/push/webpush';

// Avisa por push a todas las cuentas Soporte cuando se crea una cuenta
// nueva (autoregistro o primer login con Google — ver
// app/api/auth/register/route.js y app/api/auth/oauth-sync/route.js).
// El "rol solicitado" es siempre Operador: ninguno de los dos caminos de
// creación automática de cuentas deja elegir un rol distinto (ver el
// comentario de arriba en register/route.js sobre por qué), así que acá
// no se muestra un rol "pedido" por la persona sino el que realmente
// va a quedar asignado. Nunca lanza, mismo criterio que el resto de los
// avisos push (ver lib/server/soporteTemporal.js).
export async function notifySoporteOfNewAccount(supabase, { name, username, email }) {
  try {
    const { data: soportes } = await supabase.from('usuarios').select('name, username').eq('role', ROLES.SOPORTE);
    const usernames = (soportes || []).map((u) => u.name || u.username);
    if (!usernames.length) return;
    await sendPushNotification(
      `${name} se creó una cuenta (usuario: ${username}, correo: ${email}). Rol asignado: Operador.`,
      { title: 'Cuenta nueva creada', url: '/', usernames }
    );
  } catch (err) {
    console.error('[CuentaNueva] No se pudo avisar a Soporte:', err.message);
  }
}
