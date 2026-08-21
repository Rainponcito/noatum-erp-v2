import { ROLES } from '@/lib/permissions';
import { sendPushNotification } from '@/lib/push/webpush';

// Push a Soporte cuando se crea cuenta (autoregistro u OAuth). El rol
// siempre es Operador en ambos caminos, así que no mostramos un "rol pedido".
// No lanza si falla, es solo un aviso.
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
