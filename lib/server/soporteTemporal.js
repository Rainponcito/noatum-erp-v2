import { ROLES } from '@/lib/permissions';
import { sendPushNotification } from '@/lib/push/webpush';

const AVISO_MINUTOS_ANTES = 10;

// push_subscriptions guarda el nombre visible, soporte_temporal el username de login.
// Hay que resolver uno a partir del otro antes de mandar el push.
async function resolvePushTarget(supabase, username) {
  const { data } = await supabase.from('usuarios').select('name, username').eq('username', username).maybeSingle();
  if (!data) return username;
  return data.name || data.username;
}

// grant vigente de la persona (lo usa requireRole y el endpoint de perfil).
// nunca lanza, un error acá no puede tumbar el login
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

// avisa a todas las cuentas Soporte. Si falla el push no debe romper la solicitud.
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

// No hay cron. Esto se dispara desde el tráfico normal de requireRole() (con throttle),
// así que si nadie está usando la app el aviso sale recién cuando alguien vuelva a entrar.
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

    // marca EXPIRADO lo vencido, solo para que el panel se vea bien (la seguridad
    // ya la garantiza el filtro expira_en > now() en getActiveGrant/requireRole)
    await supabase
      .from('soporte_temporal')
      .update({ estado: 'EXPIRADO' })
      .eq('estado', 'ACTIVO')
      .lte('expira_en', now.toISOString());
  } catch (err) {
    console.error('[SoporteTemporal] Barrido de vencimientos falló (no crítico):', err.message);
  }
}
