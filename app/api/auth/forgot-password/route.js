import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { serverError } from '@/lib/apiError';
import { checkRateLimit, registerFailedAttempt } from '@/lib/auth/loginRateLimit';

// Mensaje único de éxito, exista o no el usuario — evita que alguien pueda
// enumerar qué usuarios/correos son válidos probando este endpoint.
const MENSAJE_GENERICO = 'Si el usuario existe, se enviaron instrucciones para restablecer la contraseña.';
const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora

export async function POST(req) {
  try {
    const { identifier } = await req.json();
    if (!identifier || !String(identifier).trim()) {
      return NextResponse.json({ error: 'Ingresa tu usuario o correo electrónico.' }, { status: 400 });
    }
    const cleanIdentifier = String(identifier).trim().toLowerCase();

    // Mismo freno best-effort que el login, para no permitir disparar
    // correos de recuperación en bucle contra la misma cuenta.
    const rl = await checkRateLimit(`forgot:${cleanIdentifier}`);
    if (rl.blocked) {
      // Igual devolvemos el mensaje genérico: ni siquiera el rate limit
      // debe filtrar si la cuenta existe.
      return NextResponse.json({ success: true, message: MENSAJE_GENERICO });
    }
    await registerFailedAttempt(`forgot:${cleanIdentifier}`);

    const supabase = getSupabaseAdmin();
    const { data: users, error } = await supabase
      .from('usuarios')
      .select('username, name, email')
      .or(`username.eq.${cleanIdentifier},email.ilike.${cleanIdentifier}`);
    if (error) throw error;

    const user = users && users[0];
    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();

      // Si las columnas de reseteo todavía no existen (migración
      // 2026_reset_password_tokens.sql pendiente de aplicar), esta
      // actualización falla — se registra en el servidor y se sigue de
      // largo sin filtrar el detalle al cliente, que siempre recibe el
      // mismo mensaje genérico.
      const { error: updateErr } = await supabase
        .from('usuarios')
        .update({ reset_token_hash: tokenHash, reset_token_expires: expiresAt })
        .eq('username', user.username);

      if (updateErr) {
        console.error('No se pudo generar el token de reseteo (¿falta aplicar la migración de reset_token?):', updateErr);
      } else {
        try {
          const { isEmailConfigured, enviarCorreoRecuperacion } = await import('@/lib/email/mailer');
          if (isEmailConfigured()) {
            // Nunca se arma con el origin de la request: si alguien entra
            // por el dominio *.vercel.app en vez del dominio real (ambos
            // sirven la misma app), el link de reseteo terminaba apuntando
            // ahí. APP_URL es el dominio canónico fijo, configurado una
            // sola vez en las variables de entorno de Vercel.
            const origin = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, '');
            // TEMP DEBUG: confirmar qué valor está resolviendo el
            // servidor en vivo — se saca apenas se confirme.
            console.log('[forgot-password][debug] APP_URL=%s NEXT_PUBLIC_APP_URL=%s req.origin=%s -> origin elegido=%s',
              process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL, new URL(req.url).origin, origin);
            const resetUrl = `${origin}/reset-password?token=${rawToken}`;
            await enviarCorreoRecuperacion({ destinatario: user.email || user.username, nombre: user.name, resetUrl });
          } else {
            console.warn('GMAIL_USER/GMAIL_APP_PASSWORD no configuradas: no se envió el correo de recuperación (token generado igual).');
          }
        } catch (emailErr) {
          console.error('No se pudo enviar el correo de recuperación:', emailErr);
        }
      }
    }

    // Siempre el mismo mensaje y el mismo status, exista o no el usuario.
    return NextResponse.json({ success: true, message: MENSAJE_GENERICO });
  } catch (err) {
    return serverError(err, 'No se pudo procesar la solicitud. Intenta nuevamente.');
  }
}
