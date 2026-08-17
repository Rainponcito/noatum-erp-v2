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

// Mensaje único para credenciales inválidas — nunca distinguir "usuario no
// encontrado" de "contraseña incorrecta", porque eso permite a un atacante
// enumerar qué nombres de usuario existen.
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

    // Modo mantenimiento: con la clave correcta y todo, solo Soporte puede
    // entrar mientras esté prendido — el resto recibe el mismo mensaje que
    // muestra la pantalla de mantenimiento. Se chequea DESPUÉS de verificar
    // la contraseña a propósito, para no delatar si el usuario existe ni
    // saltarse el rate limit de intentos fallidos.
    if (user.role !== ROLES.SOPORTE) {
      const mant = await getMantenimiento(supabase);
      if (mant.activo) {
        return NextResponse.json(
          { error: mant.mensaje || 'El sistema está en mantenimiento. Vuelve a intentar más tarde.', code: 'MANTENIMIENTO' },
          { status: 503 }
        );
      }
    }

    // Migración en caliente: si la contraseña todavía estaba en texto
    // plano, se re-guarda hasheada ahora que se verificó correctamente.
    let passwordHash = user.password;
    if (!isHashed(user.password)) {
      passwordHash = hashPassword(password);
      try {
        await supabase.from('usuarios').update({ password: passwordHash }).eq('username', cleanUsername);
      } catch (rehashErr) {
        console.error('No se pudo migrar la contraseña a hash:', rehashErr);
      }
    }

    // Segundo paso: código de 4 dígitos por correo — se pide UNA sola vez
    // por cuenta, no en cada login. Se vuelve a pedir solo cuando
    // `otp_verificado` se resetea a false: al restablecer la contraseña
    // (ver reset-password/route.js). Si el usuario no tiene correo
    // cargado (cuentas viejas de antes de que fuera obligatorio), se
    // salta directo.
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
        // No se pudo mandar el código — no tiene sentido dejar a la
        // persona esperando uno que nunca va a llegar.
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
