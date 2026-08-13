import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { generarCodigoOtp, hashOtp } from '@/lib/auth/otp';
import { enviarCorreoOtp } from '@/lib/email/mailer';
import { serverError } from '@/lib/apiError';

const MAX_REENVIOS = 3;
const COOLDOWN_MS = 30 * 1000;

export async function POST(request) {
  try {
    const { token } = await request.json();
    if (!token) {
      return NextResponse.json({ error: 'Falta el token' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: otp, error: otpErr } = await supabase
      .from('login_otp')
      .select('*')
      .eq('token', token)
      .maybeSingle();
    if (otpErr) throw otpErr;

    if (!otp || new Date(otp.expira).getTime() < Date.now()) {
      if (otp) await supabase.from('login_otp').delete().eq('token', token);
      return NextResponse.json({ error: 'El código venció. Vuelve a iniciar sesión para pedir uno nuevo.', code: 'OTP_EXPIRADO' }, { status: 401 });
    }

    const desdeUltimoEnvio = Date.now() - new Date(otp.ultimo_envio).getTime();
    if (desdeUltimoEnvio < COOLDOWN_MS) {
      const restanteSeg = Math.ceil((COOLDOWN_MS - desdeUltimoEnvio) / 1000);
      return NextResponse.json({ error: `Espera ${restanteSeg} segundo(s) antes de pedir otro código.` }, { status: 429 });
    }
    if (otp.reenvios >= MAX_REENVIOS) {
      return NextResponse.json({ error: 'Ya se reenvió el código varias veces. Vuelve a iniciar sesión para intentar de nuevo.', code: 'OTP_SIN_REENVIOS' }, { status: 429 });
    }

    const { data: users, error: userErr } = await supabase
      .from('usuarios')
      .select('name, email')
      .eq('username', otp.username);
    if (userErr) throw userErr;
    const user = users?.[0];
    if (!user?.email) {
      return NextResponse.json({ error: 'Este usuario ya no tiene un correo cargado.' }, { status: 400 });
    }

    const codigo = generarCodigoOtp();
    try {
      await enviarCorreoOtp({ destinatario: user.email, nombre: user.name, codigo });
    } catch (envioErr) {
      console.error('No se pudo reenviar el código de login por correo:', envioErr);
      return NextResponse.json({ error: 'No se pudo reenviar el código por correo. Intenta de nuevo en unos segundos.' }, { status: 503 });
    }

    await supabase.from('login_otp').update({
      codigo_hash: hashOtp(codigo),
      intentos: 0,
      reenvios: otp.reenvios + 1,
      ultimo_envio: new Date().toISOString(),
      expira: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    }).eq('token', token);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo reenviar el código.');
  }
}
