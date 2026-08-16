import webpush from 'web-push';
import { getSupabaseAdmin } from '@/lib/supabase/server';

// Notificaciones push del navegador — alternativa a WhatsApp elegida
// para "Guías a chequear": no depende de ninguna cuenta externa ni
// aprobación de terceros, cada persona activa el permiso una vez desde
// la propia app (ver components/business/GuiasDespachoView.jsx) y
// queda suscrita en push_subscriptions. Mismo criterio que
// lib/whatsapp/twilio.js: sin las claves VAPID configuradas, el envío
// queda en estado "no configurado" y nunca rompe el flujo que lo dispara
// (ej. subir una guía nueva).
export function isPushConfigured() {
  return Boolean(
    process.env.VAPID_PRIVATE_KEY &&
    (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY)
  );
}

// El estándar Web Push exige que el "subject" sea una URL completa
// (mailto: o https:) — un correo suelto como "soporte@noatum.cl" lo
// rechaza en seco (webpush.setVapidDetails lanza sincrónicamente, antes
// de intentar mandar nada). Si alguien carga VAPID_SUBJECT en Vercel
// como un correo pelado, se le agrega "mailto:" solo en vez de que el
// envío quede roto hasta que alguien note el detalle en los logs.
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

// Manda `body` a TODAS las suscripciones activas (cualquier persona que
// haya activado los avisos, sin importar rol específico — mismo público
// que ya puede ver la cola de Guías a chequear), o solo a `usernames`
// puntuales si se pasa esa opción (ej. avisar solo a Soporte, o solo a
// la persona a la que se le venció el tiempo de acceso temporal — ver
// lib/server/soporteTemporal.js). El campo `username` en
// push_subscriptions guarda el nombre visible (auth.user.name ||
// auth.user.username, ver app/api/push/subscribe/route.js), así que el
// filtro compara contra ese mismo campo. Nunca lanza: un envío
// individual que falle solo se loguea; si el navegador reporta la
// suscripción como vencida (404/410), se borra de la base para no
// reintentar en vano cada vez.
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
  // TTL generoso (4 semanas, el máximo default de la librería) + urgencia
  // alta: si el dispositivo está sin internet en el momento del envío, el
  // servicio de push (FCM/Mozilla/APNs) la retiene y se la entrega apenas
  // el dispositivo reconecta — sin esto, un TTL corto podría descartarla
  // antes de que la persona vuelva a tener señal.
  const options = { TTL: 2419200, urgency: 'high' };
  let sent = 0;
  const stale = [];
  for (const sub of subs) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, options);
      sent += 1;
    } catch (err) {
      // 404/410 = el navegador dio de baja el endpoint. 403 = la
      // suscripción quedó firmada con un par de claves VAPID distinto al
      // configurado ahora (ej. después de rotar las claves) — en ambos
      // casos jamás va a funcionar de nuevo con reintentos, así que se
      // borra para que la persona la reactive desde la app.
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
