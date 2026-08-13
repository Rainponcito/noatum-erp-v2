import { getSupabaseAdmin } from '@/lib/supabase/server';

// Notificaciones de WhatsApp vía Twilio — único punto por el que la app
// manda mensajes de WhatsApp. Mismo criterio que lib/email/mailer.js:
// sin credenciales configuradas, isWhatsAppConfigured() devuelve false y
// el llamador sigue funcionando igual (la guía se sube igual, solo que
// sin avisar por WhatsApp) — nunca debe romper la subida de una guía por
// esto.
export function isWhatsAppConfigured() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_WHATSAPP_FROM
  );
}

// Destinatarios configurables desde Administración (whatsapp_configuracion),
// no hardcodeados — a diferencia de las credenciales de Twilio (esas sí
// son secretas y viven solo en variables de entorno).
async function getDestinatarios() {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('whatsapp_configuracion')
    .select('destinatarios, activo')
    .eq('activo', true)
    .limit(1)
    .maybeSingle();
  if (error || !data) return [];
  return Array.isArray(data.destinatarios) ? data.destinatarios.filter(Boolean) : [];
}

// Un solo envío de bajo nivel — usado tanto por las notificaciones
// best-effort (sendWhatsAppNotification) como por el código de
// verificación de login (sendWhatsAppOtp, que sí necesita saber si
// realmente salió). Devuelve true/false, nunca lanza — cada llamador
// decide qué hacer con una falla. `campos` son los parámetros propios de
// Twilio (Body para texto libre, o ContentSid/ContentVariables para un
// mensaje de plantilla aprobada — WhatsApp exige plantilla para mensajes
// que la empresa inicia primero, como el código de login).
async function enviarUno(numero, campos) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM; // ej. "whatsapp:+14155238886"
  const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  try {
    const body = new URLSearchParams({
      From: from.startsWith('whatsapp:') ? from : `whatsapp:${from}`,
      To: numero.startsWith('whatsapp:') ? numero : `whatsapp:${numero}`,
      ...campos,
    });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    if (res.ok) return true;
    const errBody = await res.text().catch(() => '');
    console.error('[WhatsApp] Twilio respondió con error', res.status, errBody.slice(0, 300));
    return false;
  } catch (err) {
    console.error('[WhatsApp] Error de red enviando a', numero, err.message);
    return false;
  }
}

// Envía `mensaje` a todos los destinatarios activos. Nunca lanza — un
// fallo de Twilio (número mal formado, cuenta sin saldo, etc.) queda
// solo logueado en el servidor, para no bloquear la operación que
// disparó la notificación (ej. subir una guía a chequear).
export async function sendWhatsAppNotification(mensaje) {
  if (!isWhatsAppConfigured()) {
    console.warn('[WhatsApp] No configurado (faltan TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_WHATSAPP_FROM) — se omite el aviso.');
    return { sent: 0, skipped: true };
  }

  const destinatarios = await getDestinatarios();
  if (!destinatarios.length) {
    console.warn('[WhatsApp] No hay destinatarios activos configurados en whatsapp_configuracion — se omite el aviso.');
    return { sent: 0, skipped: true };
  }

  let sent = 0;
  for (const numero of destinatarios) {
    if (await enviarUno(numero, { Body: mensaje })) sent += 1;
  }
  return { sent, skipped: false };
}

// Código de verificación de login — a un número PUNTUAL (el del usuario
// que se está logueando), no a la lista de destinatarios de
// whatsapp_configuracion (esa es para avisos operativos del equipo, no
// para autenticación individual). A diferencia de la notificación de
// arriba, acá el llamador SÍ necesita saber si realmente se mandó: si
// Twilio falla, el login no puede quedar esperando un código que nunca
// va a llegar.
//
// WhatsApp exige una plantilla (Content Template) aprobada para
// cualquier mensaje que la empresa inicia primero — texto libre da error
// 21654 "ContentSid Required". La plantilla se crea una vez en Twilio
// Console (Content Template Builder) con una variable {{1}} para el
// código, y su SID (empieza con "HX...") va en TWILIO_OTP_CONTENT_SID.
export async function sendWhatsAppOtp(numero, codigo) {
  if (!isWhatsAppConfigured()) {
    return { ok: false, reason: 'WhatsApp no está configurado en el servidor.' };
  }
  const contentSid = process.env.TWILIO_OTP_CONTENT_SID;
  if (!contentSid) {
    return { ok: false, reason: 'Falta configurar la plantilla de WhatsApp en el servidor (TWILIO_OTP_CONTENT_SID).' };
  }
  const ok = await enviarUno(numero, {
    ContentSid: contentSid,
    ContentVariables: JSON.stringify({ '1': codigo }),
  });
  return ok ? { ok: true } : { ok: false, reason: 'No se pudo enviar el código por WhatsApp. Intentá de nuevo en unos segundos.' };
}
