import { getSupabaseAdmin } from '@/lib/supabase/server';

// único punto por el que la app manda WhatsApp. Sin credenciales configuradas
// esto devuelve false y el llamador sigue igual (mismo criterio que mailer.js)
export function isWhatsAppConfigured() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_WHATSAPP_FROM
  );
}

// destinatarios vienen de whatsapp_configuracion, no hardcodeados (las
// credenciales de Twilio sí son secretas y solo viven en env vars)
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

// envío de bajo nivel, lo usan sendWhatsAppNotification y sendWhatsAppOtp.
// true/false, nunca lanza. campos: Body para texto libre, o
// ContentSid/ContentVariables para plantilla (WhatsApp exige plantilla
// aprobada cuando el mensaje lo inicia la empresa, como el OTP de login)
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

// nunca lanza, un fallo de Twilio solo queda logueado — no debe bloquear
// lo que disparó la notificación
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

// va a un número puntual, no a whatsapp_configuracion (esa es para avisos
// operativos del equipo). acá sí importa saber si se mandó: si Twilio falla
// el login no puede quedar esperando un código que nunca llega.
//
// ojo: texto libre tira error 21654 "ContentSid Required", WhatsApp exige
// plantilla aprobada. se crea en Twilio Console (Content Template Builder)
// con variable {{1}}, el SID (empieza "HX...") va en TWILIO_OTP_CONTENT_SID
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
