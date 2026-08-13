import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { verificarHashOtp } from '@/lib/auth/otp';
import { finalizarLogin } from '@/lib/auth/finishLogin';
import { isHashed, hashPassword } from '@/lib/auth/password';
import { serverError } from '@/lib/apiError';

const MAX_INTENTOS = 5;

// Paso 2 del login/registro: verifica el código de 4 dígitos mandado por
// correo (ver app/api/auth/login/route.js y app/api/auth/register/route.js)
// y recién ACÁ crea la sesión real — hasta este punto, ni un login con
// contraseña correcta ni un registro recién creado tienen ninguna cookie
// de sesión válida.
export async function POST(request) {
  try {
    const { token, codigo } = await request.json();
    if (!token || !codigo) {
      return NextResponse.json({ error: 'Falta el token o el código' }, { status: 400 });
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

    if (!verificarHashOtp(codigo, otp.codigo_hash)) {
      const intentos = otp.intentos + 1;
      if (intentos >= MAX_INTENTOS) {
        await supabase.from('login_otp').delete().eq('token', token);
        return NextResponse.json({ error: 'Demasiados intentos incorrectos. Vuelve a iniciar sesión para pedir un código nuevo.', code: 'OTP_BLOQUEADO' }, { status: 429 });
      }
      await supabase.from('login_otp').update({ intentos }).eq('token', token);
      return NextResponse.json({ error: `Código incorrecto (te quedan ${MAX_INTENTOS - intentos} intento(s)).`, code: 'OTP_INCORRECTO' }, { status: 401 });
    }

    // Código correcto — de un solo uso, se borra ya mismo (antes de
    // crear la sesión, no después: si algo falla creando la sesión no
    // queremos que el código siga siendo válido para reintentar).
    await supabase.from('login_otp').delete().eq('token', token);

    // Marca la cuenta como verificada: la próxima vez que este usuario
    // inicie sesión, login/route.js va a saltar el paso del código
    // (hasta que se resetee: contraseña restablecida).
    await supabase.from('usuarios').update({ otp_verificado: true }).eq('username', otp.username);

    const { data: users, error: userErr } = await supabase
      .from('usuarios')
      .select('username, name, role, password, avatar')
      .eq('username', otp.username);
    if (userErr) throw userErr;
    const user = users && users[0];
    if (!user) {
      return NextResponse.json({ error: 'El usuario ya no existe.' }, { status: 401 });
    }

    const passwordHash = isHashed(user.password) ? user.password : hashPassword(user.password);
    return await finalizarLogin(user, passwordHash, request);
  } catch (err) {
    return serverError(err, 'No se pudo verificar el código.');
  }
}
