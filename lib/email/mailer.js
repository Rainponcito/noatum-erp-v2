import nodemailer from 'nodemailer';
import NOATUM_LOGO_PNG_BASE64 from '../pdf/logoBase64';

// Correo vía Gmail SMTP, no requiere verificar dominio propio — se manda
// con la cuenta de Gmail existente usando una Contraseña de aplicación
// (necesita 2FA activado para generarla). Nunca se expone al frontend.
// Límite de Gmail: ~500 correos/día, de sobra para el volumen de este ERP.
export function isEmailConfigured() {
  return getMissingEmailConfig().length === 0;
}

export function getMissingEmailConfig() {
  const missing = [];
  if (!process.env.GMAIL_USER) missing.push('GMAIL_USER');
  if (!process.env.GMAIL_APP_PASSWORD) missing.push('GMAIL_APP_PASSWORD');
  return missing;
}

let transporterCache = null;
function getTransporter() {
  if (transporterCache) return transporterCache;
  transporterCache = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
    // Timeouts explícitos: sin esto un envío se puede quedar colgado si Gmail no responde.
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
  return transporterCache;
}

function fromHeader() {
  const nombre = process.env.EMAIL_FROM_NAME || 'Noatum ERP';
  // Gmail exige que el remitente real sea la cuenta autenticada — no se
  // puede mandar "as" otra dirección sin un alias configurado en Gmail.
  return `"${nombre}" <${process.env.GMAIL_USER}>`;
}

// Logo como adjunto inline con cid, no data-URI en <img src> — Gmail y
// otros bloquean base64 incrustado en el HTML por seguridad.
let logoBufferCache = null;
function logoAttachment() {
  if (!logoBufferCache) logoBufferCache = Buffer.from(NOATUM_LOGO_PNG_BASE64, 'base64');
  return { filename: 'noatum-logo.png', content: logoBufferCache, cid: 'noatum-logo', contentDisposition: 'inline' };
}

// Plantilla base para todos los correos transaccionales — tablas, no
// flex/grid, porque es lo único confiable en Outlook.
function renderEmailShell(bodyHtml) {
  return `<!DOCTYPE html>
<html lang="es">
  <body style="margin:0; padding:0; background-color:#f1f5f9;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9; padding:32px 16px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px; background-color:#ffffff; border-radius:16px; border:1px solid #e2e8f0;">
            <tr>
              <td style="padding:28px 32px 22px; text-align:center; border-bottom:1px solid #eef2f7;">
                <img src="cid:noatum-logo" alt="Noatum Logistics" width="160" style="display:block; margin:0 auto; height:auto; border:0;" />
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px; background-color:#f8fafc; border-top:1px solid #eef2f7; border-radius:0 0 16px 16px;">
                <p style="margin:0; font-size:12px; line-height:18px; color:#94a3b8; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
                  Este es un mensaje automático de Noatum ERP. Por favor, no respondas directamente a este correo.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

const P = 'margin:0 0 16px; font-size:14px; line-height:22px; color:#334155;';
const P_MUTED = 'margin:0; font-size:12px; line-height:18px; color:#94a3b8; word-break:break-all;';

export async function enviarCorreoProtocolo({ destinatarios, cc, asunto, cuerpoHtml, pdfBuffer, nombreArchivo }) {
  if (!isEmailConfigured()) {
    const err = new Error(`El envío de correo no está configurado. Faltan variables de entorno: ${getMissingEmailConfig().join(', ')}.`);
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  try {
    return await getTransporter().sendMail({
      from: fromHeader(),
      to: destinatarios,
      cc: cc && cc.length ? cc : undefined,
      subject: asunto,
      html: renderEmailShell(cuerpoHtml),
      attachments: [
        logoAttachment(),
        ...(pdfBuffer ? [{ filename: nombreArchivo || 'protocolo.pdf', content: pdfBuffer }] : []),
      ],
    });
  } catch (error) {
    const err = new Error(error.message || 'Error al enviar el correo');
    err.providerMessage = error.message;
    throw err;
  }
}

// Código de verificación del segundo paso del login (ver app/api/auth/login/route.js).
export async function enviarCorreoOtp({ destinatario, nombre, codigo }) {
  if (!isEmailConfigured()) {
    const err = new Error(`El envío de correo no está configurado. Faltan variables de entorno: ${getMissingEmailConfig().join(', ')}.`);
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const bodyHtml = `
    <p style="${P}">Hola${nombre ? ` ${nombre}` : ''},</p>
    <p style="${P}">Recibimos una solicitud para iniciar sesión en tu cuenta de Noatum ERP. Usa el siguiente código para completar el inicio de sesión:</p>
    <div style="margin:24px 0; text-align:center;">
      <span style="display:inline-block; padding:14px 28px; background-color:#f1f5f9; border:1px solid #e2e8f0; border-radius:12px; font-size:32px; font-weight:700; letter-spacing:8px; color:#0b3d63;">${codigo}</span>
    </div>
    <p style="${P}">Este código vence en 5 minutos.</p>
    <p style="${P_MUTED}">Si no fuiste tú quien solicitó este código, ignora este mensaje: tu cuenta continúa segura.</p>
  `;

  try {
    return await getTransporter().sendMail({
      from: fromHeader(),
      to: [destinatario],
      subject: `${codigo} es tu código de verificación — Noatum ERP`,
      html: renderEmailShell(bodyHtml),
      attachments: [logoAttachment()],
    });
  } catch (error) {
    const err = new Error(error.message || 'Error al enviar el correo');
    err.providerMessage = error.message;
    throw err;
  }
}

// Si Gmail rechaza el envío, se propaga el error — nunca se muestra tal cual al usuario final.
export async function enviarCorreoRecuperacion({ destinatario, nombre, resetUrl }) {
  if (!isEmailConfigured()) {
    const err = new Error(`El envío de correo no está configurado. Faltan variables de entorno: ${getMissingEmailConfig().join(', ')}.`);
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const bodyHtml = `
    <p style="${P}">Hola${nombre ? ` ${nombre}` : ''},</p>
    <p style="${P}">Recibimos una solicitud para restablecer la contraseña de tu cuenta de Noatum ERP. Haz clic en el siguiente botón para continuar:</p>
    <div style="margin:28px 0; text-align:center;">
      <a href="${resetUrl}" style="display:inline-block; padding:12px 28px; background-color:#0b3d63; color:#ffffff; font-size:14px; font-weight:700; text-decoration:none; border-radius:10px;">Restablecer contraseña</a>
    </div>
    <p style="${P}">Este enlace vence en 1 hora.</p>
    <p style="${P_MUTED}">Si no solicitaste este cambio, ignora este mensaje: tu contraseña actual seguirá funcionando con normalidad.<br/>Si el botón no funciona, copia y pega este enlace en tu navegador:<br/>${resetUrl}</p>
  `;

  try {
    return await getTransporter().sendMail({
      from: fromHeader(),
      to: [destinatario],
      subject: 'Restablecer tu contraseña — Noatum ERP',
      html: renderEmailShell(bodyHtml),
      attachments: [logoAttachment()],
    });
  } catch (error) {
    const err = new Error(error.message || 'Error al enviar el correo');
    err.providerMessage = error.message;
    throw err;
  }
}
