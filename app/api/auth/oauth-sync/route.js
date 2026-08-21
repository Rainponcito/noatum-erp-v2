import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { createSignedSession } from '@/lib/auth/sessions';
import { touchKnownSession } from '@/lib/auth/multiSession';
import { cookies } from 'next/headers';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { notifySoporteOfNewAccount } from '@/lib/server/notificarCuentaNueva';

// el navegador ya hizo el login OAuth con Supabase Auth (ver lib/supabase/client.js)
// y manda el access_token. Se revalida con auth.getUser antes de crear la sesión propia,
// nunca se confía directo en el token del cliente.
export async function POST(req) {
  try {
    const { access_token } = await req.json();
    if (!access_token) {
      return NextResponse.json({ error: 'Falta el token de acceso de Google.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(access_token);
    if (error || !data?.user) {
      return NextResponse.json({ error: 'No se pudo verificar la sesión de Google.' }, { status: 401 });
    }

    const supabaseUser = data.user;
    const email = supabaseUser.email;
    if (!email) {
      return NextResponse.json({ error: 'No se recibió un correo válido desde Google.' }, { status: 400 });
    }

    const cleanUsername = email.trim().toLowerCase();

    const { data: dbUsers, error: dbError } = await supabase
      .from('usuarios')
      .select('username, name, role, avatar')
      .eq('username', cleanUsername);
    if (dbError) throw dbError;

    let user = dbUsers && dbUsers[0];
    if (!user) {
      // primer login con este correo -> cuenta nueva como operador, igual que el autoregistro
      const newUser = {
        username: cleanUsername,
        name: supabaseUser.user_metadata?.full_name || supabaseUser.user_metadata?.name || email.split('@')[0],
        role: ROLES.OPERADOR,
        // password es NOT NULL en la tabla pero esta cuenta solo entra por Google,
        // así que va un valor random que nunca se usa para verificar nada
        password: `google-oauth-managed-${crypto.randomUUID()}`,
        avatar: supabaseUser.user_metadata?.avatar_url || null,
        email: cleanUsername,
      };

      const { error: insertError } = await supabase.from('usuarios').insert(newUser);
      if (insertError) throw insertError;
      user = newUser;

      await notifySoporteOfNewAccount(supabase, { name: newUser.name, username: newUser.username, email: newUser.email });
    }

    const sessionToken = await createSignedSession({ username: user.username, request: req });
    const cookieStore = await cookies();
    cookieStore.set('session_token', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 1 semana
    });
    touchKnownSession(cookieStore, user.username);

    return NextResponse.json({
      success: true,
      user: { username: user.username, name: user.name, role: user.role, avatar: user.avatar },
    });
  } catch (err) {
    return serverError(err, 'No se pudo iniciar sesión con Google.');
  }
}
