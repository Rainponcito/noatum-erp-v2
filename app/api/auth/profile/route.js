import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { uploadToR2, parseDataUrl } from '@/lib/storage/r2';
import { verifyPassword, hashPassword } from '@/lib/auth/password';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { getPendingRequest } from '@/lib/server/soporteTemporal';

// identidad real según la cookie session_token, no lo que haya en localStorage.
// useAuth.js la llama al montar y al volver a foco, para pillar el caso de
// una tablet compartida donde otra persona inició sesión en la misma pestaña.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { data: user, error } = await auth.supabase
      .from('usuarios')
      .select('username, name, role, avatar')
      .eq('username', auth.user.username)
      .maybeSingle();
    if (error) throw error;
    if (!user) return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });

    // `role` es el efectivo (calculado por requireRole, ver soporteTemporal.js),
    // así los chequeos de permiso en el cliente tratan a esta persona como Soporte
    // sin tocarlos uno por uno. `baseRole` es el real, para el badge de "temporal".
    const tieneAccesoTemporal = !!auth.user.tempGrantExpiraEn;
    const pendiente = auth.user.baseRole !== ROLES.SOPORTE && !tieneAccesoTemporal
      ? await getPendingRequest(auth.supabase, user.username)
      : null;

    // tour_completado en query aparte, fail-open a "ya lo vio" si la
    // columna no existe todavía (no puede tumbar el SELECT de arriba)
    let tourCompletado = true;
    try {
      const { data: tourRow } = await auth.supabase
        .from('usuarios')
        .select('tour_completado')
        .eq('username', user.username)
        .maybeSingle();
      if (tourRow) tourCompletado = !!tourRow.tour_completado;
    } catch {}

    return NextResponse.json({
      user: {
        ...user,
        role: auth.user.role,
        baseRole: auth.user.baseRole,
        tempGrant: tieneAccesoTemporal ? { expiraEn: auth.user.tempGrantExpiraEn } : null,
        tempGrantPendiente: !!pendiente,
        tourCompletado,
      },
    });
  } catch (err) {
    return serverError(err, 'No se pudo obtener el perfil.');
  }
}

// siempre usa el username de la sesión, nunca el del body (si no, cualquiera
// cambia la contraseña de otro con solo editar el campo)
export async function POST(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { currentPassword, newPassword, avatar } = await req.json();
    const cleanUsername = auth.user.username.trim().toLowerCase();
    const supabase = auth.supabase;

    const { data: users, error: userError } = await supabase
      .from('usuarios')
      .select('password, name, role, avatar')
      .eq('username', cleanUsername);
    if (userError) throw userError;
    if (!users || users.length === 0) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });
    }

    const user = users[0];

    if (newPassword) {
      if (String(newPassword).length < 6) {
        return NextResponse.json({ error: 'La nueva contraseña debe tener al menos 6 caracteres' }, { status: 400 });
      }
      if (!currentPassword) {
        return NextResponse.json({ error: 'Debes proporcionar la contraseña actual para cambiarla' }, { status: 400 });
      }
      if (!verifyPassword(currentPassword, user.password)) {
        return NextResponse.json({ error: 'La contraseña actual es incorrecta' }, { status: 400 });
      }
      const { error: passError } = await supabase
        .from('usuarios')
        .update({ password: hashPassword(newPassword) })
        .eq('username', cleanUsername);
      if (passError) throw passError;
    }

    if (avatar !== undefined) {
      if (avatar === null || avatar === '') {
        const { error: clearError } = await supabase
          .from('usuarios')
          .update({ avatar: null })
          .eq('username', cleanUsername);
        if (clearError) throw clearError;
      } else if (avatar.startsWith('data:')) {
        const parsed = parseDataUrl(avatar);
        if (!parsed) {
          return NextResponse.json({ error: 'Formato de imagen inválido' }, { status: 400 });
        }

        const { mimeType, buffer } = parsed;
        const ext = mimeType.split('/')[1] || 'png';
        const fileName = `avatar_${Date.now()}.${ext}`;
        const objectKey = `usuarios/${cleanUsername}/${fileName}`;

        const publicUrl = await uploadToR2(buffer, objectKey, mimeType);

        const { error: avatarError } = await supabase
          .from('usuarios')
          .update({ avatar: publicUrl })
          .eq('username', cleanUsername);
        if (avatarError) throw avatarError;
      }
    }

    const { data: updatedUsers, error: updatedError } = await supabase
      .from('usuarios')
      .select('username, name, role, avatar')
      .eq('username', cleanUsername);
    if (updatedError) throw updatedError;
    const updatedUser = updatedUsers[0];

    return NextResponse.json({
      success: true,
      user: {
        username: updatedUser.username,
        name: updatedUser.name,
        role: updatedUser.role,
        avatar: updatedUser.avatar
      }
    });
  } catch (err) {
    return serverError(err, 'No se pudo actualizar el perfil.');
  }
}
