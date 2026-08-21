import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { verifyPassword, hashPassword, isHashed } from '@/lib/auth/password';
import { checkRateLimit, registerFailedAttempt, clearAttempts } from '@/lib/auth/loginRateLimit';
import { serverError } from '@/lib/apiError';
import { finalizarLogin } from '@/lib/auth/finishLogin';
import { generarCodigoOtp, generarTokenOtp, hashOtp, enmascararEmail } from '@/lib/auth/otp';
import { enviarCorreoOtp } from '@/lib/email/mailer';
import { getMantenimiento } from '@/lib/server/mantenimiento';
import { ROLES } from '@/lib/permissions';

// nunca distinguir "usuario no existe" de "contraseña incorrecta" (enumeración)
const CREDENCIALES_INVALIDAS = 'Usuario o contraseña incorrectos.';

export async function POST(request) {
  try {
    const { username, password } = await request.json();

    if (!username || !password) {
      return NextResponse.json({ error: 'Usuario y contraseña son obligatorios' }, { status: 400 });
    }

    const cleanUsername = username.trim().toLowerCase();
    const rateLimitKey = cleanUsername;
    const rl = await checkRateLimit(rateLimitKey);
    if (rl.blocked) {
      const minutos = Math.ceil(rl.retryAfterMs / 60000);
      return NextResponse.json(
        { error: `Demasiados intentos fallidos. Intenta nuevamente en ${minutos} minuto(s).` },
        { status: 429 }
      );
    }

    const supabase = getSupabaseAdmin();

    const { data: users, error } = await supabase
      .from('usuarios')
      .select('username, name, role, password, avatar, email, otp_verificado')
      .eq('username', cleanUsername);
    if (error) throw error;

    const user = users && users[0];
    if (!user || !verifyPassword(password, user.password)) {
      await registerFailedAttempt(rateLimitKey);
      return NextResponse.json({ error: CREDENCIALES_INVALIDAS }, { status: 401 });
    }

    await clearAttempts(rateLimitKey);

    // con mantenimiento prendido solo entra Soporte. se chequea después de
    // validar la contraseña a propósito, para no saltarse el rate limit
    if (user.role !== ROLES.SOPORTE) {
      const mant = await getMantenimiento(supabase);
      if (mant.activo) {
        return NextResponse.json(
          { error: mant.mensaje || 'El sistema está en mantenimiento. Vuelve a intentar más tarde.', code: 'MANTENIMIENTO' },
          { status: 503 }
        );
      }
    }

    // password en texto plano (cuentas viejas) -> se rehashea acá
    let passwordHash = user.password;
    if (!isHashed(user.password)) {
      passwordHash = hashPassword(password);
      try {
        await supabase.from('usuarios').update({ password: passwordHash }).eq('username', cleanUsername);
      } catch (rehashErr) {
        console.error('No se pudo migrar la contraseña a hash:', rehashErr);
      }
    }

    // OTP por correo, solo una vez por cuenta (se resetea otp_verificado al
    // cambiar contraseña, ver reset-password/route.js). Sin email cargado, se salta.
    if (user.email && !user.otp_verificado) {
      const codigo = generarCodigoOtp();
      const token = generarTokenOtp();
      const { error: otpInsertErr } = await supabase.from('login_otp').insert({
        token,
        username: user.username,
        codigo_hash: hashOtp(codigo),
        expira: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
      if (otpInsertErr) throw otpInsertErr;

      try {
        await enviarCorreoOtp({ destinatario: user.email, nombre: user.name, codigo });
      } catch (envioErr) {
        console.error('No se pudo enviar el código de login por correo:', envioErr);
        await supabase.from('login_otp').delete().eq('token', token);
        return NextResponse.json({ error: 'No se pudo enviar el código por correo. Intenta de nuevo en unos segundos.' }, { status: 503 });
      }

      return NextResponse.json({
        requiresOtp: true,
        token,
        emailMasked: enmascararEmail(user.email),
      });
    }

    return await finalizarLogin(user, passwordHash, request);
  } catch (err) {
    return serverError(err, 'No se pudo iniciar sesión. Intenta nuevamente.');
  }
}
