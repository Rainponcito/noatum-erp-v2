import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { ROLES } from '@/lib/permissions';
import { hashPassword } from '@/lib/auth/password';
import { serverError } from '@/lib/apiError';
import { generarCodigoOtp, generarTokenOtp, hashOtp, enmascararEmail } from '@/lib/auth/otp';
import { enviarCorreoOtp } from '@/lib/email/mailer';
import { notifySoporteOfNewAccount } from '@/lib/server/notificarCuentaNueva';

// Autoregistro público desde la pantalla de login. A propósito el rol NO
// se toma nunca del cliente: cualquier visitante sin sesión podía antes
// elegir "administrador" en el formulario y el backend lo aceptaba tal
// cual — un registro público solo puede crear cuentas de operador; un
// administrador tiene que asignar los roles con más privilegio desde
// Administración > Usuarios (requireRole ahí sí exige sesión de admin).
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  try {
    const { username, password, name, email } = await request.json();

    if (!username || !password || !name || !email) {
      return NextResponse.json({ error: 'Todos los campos son obligatorios, incluido el correo electrónico.' }, { status: 400 });
    }
    if (String(password).length < 6) {
      return NextResponse.json({ error: 'La contraseña debe tener al menos 6 caracteres' }, { status: 400 });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json({ error: 'Ingresa un correo electrónico válido.' }, { status: 400 });
    }

    const cleanUsername = username.trim().toLowerCase();
    const supabase = getSupabaseAdmin();

    const { data: existing, error: existingError } = await supabase
      .from('usuarios')
      .select('username')
      .eq('username', cleanUsername);
    if (existingError) throw existingError;
    if (existing && existing.length > 0) {
      return NextResponse.json({ error: 'El nombre de usuario ya existe' }, { status: 400 });
    }

    const { data: existingEmail, error: existingEmailError } = await supabase
      .from('usuarios')
      .select('username')
      .ilike('email', cleanEmail);
    if (existingEmailError) throw existingEmailError;
    if (existingEmail && existingEmail.length > 0) {
      return NextResponse.json({ error: 'Ese correo electrónico ya está registrado en otra cuenta.' }, { status: 400 });
    }

    const role = ROLES.OPERADOR;
    const cleanName = name.trim();
    const { error: insertError } = await supabase
      .from('usuarios')
      .insert({ username: cleanUsername, name: cleanName, role, password: hashPassword(password), email: cleanEmail });
    if (insertError) throw insertError;

    await notifySoporteOfNewAccount(supabase, { name: cleanName, username: cleanUsername, email: cleanEmail });

    // Mismo segundo paso que el login (ver app/api/auth/login/route.js):
    // confirma que la cuenta realmente es dueña del correo antes de crear
    // la sesión real. Antes esta ruta devolvía éxito y user directo, sin
    // pasar por finalizarLogin() en ningún momento — la cuenta quedaba
    // creada pero sin ninguna cookie de sesión válida, y el frontend
    // igual la mostraba como "adentro" (una sesión fantasma del lado del
    // cliente, sin nada real detrás en el servidor).
    const codigo = generarCodigoOtp();
    const token = generarTokenOtp();
    const { error: otpInsertErr } = await supabase.from('login_otp').insert({
      token,
      username: cleanUsername,
      codigo_hash: hashOtp(codigo),
      expira: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
    if (otpInsertErr) throw otpInsertErr;

    try {
      await enviarCorreoOtp({ destinatario: cleanEmail, nombre: cleanName, codigo });
    } catch (envioErr) {
      console.error('No se pudo enviar el código de verificación de cuenta nueva:', envioErr);
      await supabase.from('login_otp').delete().eq('token', token);
      return NextResponse.json({ error: 'La cuenta se creó, pero no se pudo enviar el código por correo. Inicia sesión con tu usuario y contraseña para pedir uno nuevo.' }, { status: 503 });
    }

    return NextResponse.json({
      requiresOtp: true,
      token,
      emailMasked: enmascararEmail(cleanEmail),
    });
  } catch (err) {
    return serverError(err, 'No se pudo crear la cuenta.');
  }
}
