import { ROLES } from '@/lib/permissions';
import { sendPushNotification } from '@/lib/push/webpush';

const AVISO_MINUTOS_ANTES = 10;

// push_subscriptions.username guarda el nombre visible (auth.user.name ||
// auth.user.username, ver app/api/push/subscribe/route.js) — soporte_temporal
// en cambio guarda el username de login. Hay que resolver uno a partir del
// otro antes de mandar un push dirigido, con el mismo criterio que usa el
// resto de la app para no inventar una segunda forma de identificar a
// alguien.
async function resolvePushTarget(supabase, username) {
  const { data } = await supabase.from('usuarios').select('name, username').eq('username', username).maybeSingle();
  if (!data) return username;
  return data.name || data.username;
}

// El grant vigente de esta persona, si tiene uno — usado tanto por
// requireRole() (para calcular el rol efectivo) como por el endpoint de
// perfil (para mostrarle la cuenta regresiva). Nunca lanza: un problema
// leyendo esta tabla no debe tumbar el login de nadie (mismo criterio que
// sesiones_activas — ver lib/auth/requireRole.js).
export async function getActiveGrant(supabase, username) {
  try {
    const { data, error } = await supabase
      .from('soporte_temporal')
      .select('id, expira_en, resuelto_por, minutos')
      .eq('username', username)
      .eq('estado', 'ACTIVO')
      .gt('expira_en', new Date().toISOString())
      .maybeSingle();
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

export async function getPendingRequest(supabase, username) {
  try {
    const { data } = await supabase
      .from('soporte_temporal')
      .select('id, solicitado_en, motivo')
      .eq('username', username)
      .eq('estado', 'SOLICITADO')
      .maybeSingle();
    return data || null;
  } catch {
    return null;
  }
}

// Avisa por push a todas las cuentas Soporte que alguien pidió acceso
// temporal. Nunca lanza — un push que falla no debe romper el flujo de
// solicitar (ver el mismo criterio en sendPushNotification).
export async function notifySoporteOfRequest(supabase, requesterDisplayName, motivo) {
  try {
    const { data: soportes } = await supabase.from('usuarios').select('name, username').eq('role', ROLES.SOPORTE);
    const usernames = (soportes || []).map((u) => u.name || u.username);
    if (!usernames.length) return;
    const body = motivo
      ? `${requesterDisplayName} pidió acceso temporal de Soporte: "${motivo}"`
      : `${requesterDisplayName} pidió acceso temporal de Soporte.`;
    await sendPushNotification(body, { title: 'Solicitud de acceso Soporte', url: '/', usernames });
  } catch (err) {
    console.error('[SoporteTemporal] No se pudo avisar a Soporte:', err.message);
  }
}

export async function notifyGranteeOfGrant(supabase, username, minutos) {
  try {
    const target = await resolvePushTarget(supabase, username);
    await sendPushNotification(
      `Te dieron acceso temporal de Soporte por ${minutos} minutos.`,
      { title: 'Acceso Soporte otorgado', url: '/', usernames: [target] }
    );
  } catch (err) {
    console.error('[SoporteTemporal] No se pudo avisar al beneficiario:', err.message);
  }
}

export async function notifyRequesterRejected(supabase, username) {
  try {
    const target = await resolvePushTarget(supabase, username);
    await sendPushNotification(
      'Tu solicitud de acceso temporal de Soporte fue rechazada.',
      { title: 'Solicitud rechazada', url: '/', usernames: [target] }
    );
  } catch (err) {
    console.error('[SoporteTemporal] No se pudo avisar el rechazo:', err.message);
  }
}

// Barrido "mejor esfuerzo" de vencimientos próximos — NO es un cron real
// (esta app no tiene un worker en segundo plano), se aprovecha el propio
// tráfico de requireRole(): cada request autenticado de CUALQUIER persona
// tiene una probabilidad de disparar este barrido (ver el throttle en
// requireRole.js), así que mientras haya alguien usando la app durante el
// horario de bodega, los avisos salen con una demora de como mucho un par
// de minutos. Si nadie tiene la app abierta, el aviso simplemente sale en
// cuanto alguien vuelva a entrar. Nunca lanza.
export async function sweepExpiringGrants(supabase) {
  try {
    const now = new Date();
    const prontoLimite = new Date(now.getTime() + AVISO_MINUTOS_ANTES * 60_000).toISOString();

    const { data: porVencer } = await supabase
      .from('soporte_temporal')
      .select('id, username, expira_en')
      .eq('estado', 'ACTIVO')
      .eq('aviso_enviado', false)
      .lte('expira_en', prontoLimite)
      .gt('expira_en', now.toISOString());

    for (const grant of porVencer || []) {
      const target = await resolvePushTarget(supabase, grant.username);
      const minutosRestantes = Math.max(1, Math.round((new Date(grant.expira_en) - now) / 60000));
      await sendPushNotification(
        `Tu acceso temporal de Soporte vence en ${minutosRestantes} minuto(s).`,
        { title: 'Acceso Soporte por vencer', url: '/', usernames: [target] }
      );
      await supabase.from('soporte_temporal').update({ aviso_enviado: true }).eq('id', grant.id);
    }

    // Prolijidad de la tabla: marcar como EXPIRADO lo que ya venció. No es
    // necesario para la seguridad (getActiveGrant y requireRole ya
    // exigen expira_en > now() en la propia consulta), pero mantiene el
    // panel de Soporte mostrando el estado real.
    await supabase
      .from('soporte_temporal')
      .update({ estado: 'EXPIRADO' })
      .eq('estado', 'ACTIVO')
      .lte('expira_en', now.toISOString());
  } catch (err) {
    console.error('[SoporteTemporal] Barrido de vencimientos falló (no crítico):', err.message);
  }
}
