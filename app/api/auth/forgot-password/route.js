import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { serverError } from '@/lib/apiError';
import { checkRateLimit, registerFailedAttempt } from '@/lib/auth/loginRateLimit';

// mismo mensaje exista o no el usuario, para no dejar enumerar cuentas
const MENSAJE_GENERICO = 'Si el usuario existe, se enviaron instrucciones para restablecer la contraseña.';
const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora

export async function POST(req) {
  try {
    const { identifier } = await req.json();
    if (!identifier || !String(identifier).trim()) {
      return NextResponse.json({ error: 'Ingresa tu usuario o correo electrónico.' }, { status: 400 });
    }
    const cleanIdentifier = String(identifier).trim().toLowerCase();

    // mismo rate limit que el login, para no spamear correos de recuperación
    const rl = await checkRateLimit(`forgot:${cleanIdentifier}`);
    if (rl.blocked) {
      // ojo: sigue devolviendo el mensaje genérico, ni el rate limit filtra info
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

      // falla si falta la migración 2026_reset_password_tokens.sql; se loguea
      // acá y el cliente sigue viendo el mensaje genérico igual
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
            // no usar req.url para el origin: entrando por *.vercel.app el link
            // de reseteo terminaba apuntando ahí en vez del dominio real
            const origin = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, '');
            // TODO sacar este log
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

    return NextResponse.json({ success: true, message: MENSAJE_GENERICO });
  } catch (err) {
    return serverError(err, 'No se pudo procesar la solicitud. Intenta nuevamente.');
  }
}
