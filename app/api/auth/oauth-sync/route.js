import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { createSignedSession } from '@/lib/auth/sessions';
import { touchKnownSession } from '@/lib/auth/multiSession';
import { cookies } from 'next/headers';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { notifySoporteOfNewAccount } from '@/lib/server/notificarCuentaNueva';

// Contraparte servidor del login con Google: el navegador ya completó el
// login OAuth contra Supabase Auth (flujo implícito, ver
// lib/supabase/client.js) y nos manda el access_token resultante. Nunca se
// confía en ese token a ciegas ni en ningún dato que lo acompañe — se lo
// valida contra Supabase Auth (auth.getUser) para obtener el correo real y
// verificado antes de crear la sesión propia de la app.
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
      // Primer login con Google para este correo: se crea la cuenta con
      // rol operador (el mínimo privilegio) — igual que el autoregistro
      // público, nunca se asigna un rol mayor automáticamente.
      const newUser = {
        username: cleanUsername,
        name: supabaseUser.user_metadata?.full_name || supabaseUser.user_metadata?.name || email.split('@')[0],
        role: ROLES.OPERADOR,
        // Cuenta gestionada por Google: no se usa contraseña propia para
        // iniciar sesión por este medio, pero la columna es NOT NULL — se
        // guarda un valor aleatorio que nunca se expone ni se usa para
        // verificar nada (el login con contraseña seguiría sin funcionar
        // para esta cuenta, solo Google).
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
