import webpush from 'web-push';
import { getSupabaseAdmin } from '@/lib/supabase/server';

// notis push del navegador, alternativa a WhatsApp para "Guías a chequear"
// (no depende de cuentas externas). Sin las claves VAPID, queda "no
// configurado" y no rompe el flujo que lo dispara — igual que twilio.js.
export function isPushConfigured() {
  return Boolean(
    process.env.VAPID_PRIVATE_KEY &&
    (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY)
  );
}

// Web Push exige que subject sea mailto: o https: — setVapidDetails
// lanza si no. Por si alguien carga VAPID_SUBJECT como correo pelado.
function normalizeVapidSubject(subject) {
  if (!subject) return 'mailto:soporte@noatum.cl';
  return /^(mailto:|https?:)/i.test(subject) ? subject : `mailto:${subject}`;
}

function configure() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  webpush.setVapidDetails(
    normalizeVapidSubject(process.env.VAPID_SUBJECT),
    publicKey,
    process.env.VAPID_PRIVATE_KEY
  );
}

// manda a todas las suscripciones activas, o solo a `usernames` si se pasa
// (ver lib/server/soporteTemporal.js). Nunca lanza — falla individual se loguea nomás.
export async function sendPushNotification(body, { title = 'Noatum ERP', url = '/', usernames } = {}) {
  if (!isPushConfigured()) {
    console.warn('[Push] No configurado (faltan VAPID_PRIVATE_KEY/NEXT_PUBLIC_VAPID_PUBLIC_KEY) — se omite el aviso.');
    return { sent: 0, skipped: true };
  }
  configure();

  const supabase = getSupabaseAdmin();
  let query = supabase.from('push_subscriptions').select('*');
  if (usernames?.length) query = query.in('username', usernames);
  const { data: subs, error } = await query;
  if (error) {
    console.error('[Push] No se pudo leer push_subscriptions:', error.message);
    return { sent: 0, skipped: true };
  }
  if (!subs?.length) {
    console.warn('[Push] Nadie tiene los avisos activados para este envío — se omite el aviso.');
    return { sent: 0, skipped: true };
  }
  console.log(`[Push] Enviando a ${subs.length} suscripción(es)...`);

  const payload = JSON.stringify({ title, body, url });
  // TTL de 4 semanas + urgencia alta, para que FCM/Mozilla/APNs la retenga si el dispositivo está sin señal
  const options = { TTL: 2419200, urgency: 'high' };
  let sent = 0;
  const stale = [];
  for (const sub of subs) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, options);
      sent += 1;
    } catch (err) {
      // 404/410: endpoint dado de baja. 403: claves VAPID rotadas. ninguno se arregla reintentando
      if (err.statusCode === 404 || err.statusCode === 410 || err.statusCode === 403) {
        stale.push(sub.endpoint);
      } else {
        console.error('[Push] Error enviando notificación:', err.statusCode, err.message);
      }
    }
  }

  if (stale.length) {
    await supabase.from('push_subscriptions').delete().in('endpoint', stale);
  }

  console.log(`[Push] Enviadas: ${sent}/${subs.length}. Vencidas/inválidas eliminadas: ${stale.length}.`);
  return { sent, skipped: false };
}
