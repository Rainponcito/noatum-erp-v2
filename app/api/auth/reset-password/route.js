import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { hashPassword } from '@/lib/auth/password';
import { serverError } from '@/lib/apiError';

export async function POST(req) {
  try {
    const { token, newPassword } = await req.json();
    if (!token || !newPassword) {
      return NextResponse.json({ error: 'Faltan datos para restablecer la contraseña.' }, { status: 400 });
    }
    if (String(newPassword).length < 6) {
      return NextResponse.json({ error: 'La contraseña debe tener al menos 6 caracteres.' }, { status: 400 });
    }

    const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
    const supabase = getSupabaseAdmin();

    const { data: users, error } = await supabase
      .from('usuarios')
      .select('username, reset_token_hash, reset_token_expires')
      .eq('reset_token_hash', tokenHash);
    if (error) {
      // columna sin migrar -> error de Supabase, se trata como "enlace inválido"
      console.error('Error al validar el token de reseteo (¿falta la migración de reset_token?):', error);
      return NextResponse.json({ error: 'El enlace no es válido o ya expiró.' }, { status: 400 });
    }

    const user = users && users[0];
    const notExpired = user?.reset_token_expires && new Date(user.reset_token_expires) > new Date();
    if (!user || !notExpired) {
      return NextResponse.json({ error: 'El enlace no es válido o ya expiró.' }, { status: 400 });
    }

    const { error: updateErr } = await supabase
      .from('usuarios')
      .update({
        password: hashPassword(newPassword),
        reset_token_hash: null,
        reset_token_expires: null,
        otp_verificado: false, // vuelve a pedir el código en el próximo login
      })
      .eq('username', user.username);
    if (updateErr) throw updateErr;

    // cierra sesiones abiertas en otros dispositivos, la contraseña vieja ya no sirve
    const { error: revokeError } = await supabase
      .from('sesiones_activas')
      .update({ revoked_at: new Date().toISOString() })
      .eq('username', user.username)
      .is('revoked_at', null);
    if (revokeError) console.error('[Reset password] No se pudieron cerrar las sesiones activas:', revokeError.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo restablecer la contraseña. Intenta nuevamente.');
  }
}
