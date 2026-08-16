import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { uploadToR2, parseDataUrl } from '@/lib/storage/r2';
import { verifyPassword, hashPassword } from '@/lib/auth/password';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { getPendingRequest } from '@/lib/server/soporteTemporal';

// GET: identidad REAL de la sesión activa (según la cookie httpOnly
// session_token), no lo que el cliente tenga cacheado en localStorage.
// useAuth.js llama esto al montar la app y cada vez que la pestaña
// vuelve a estar visible, para detectar el caso de un dispositivo
// compartido (ej. una tablet de bodega) donde OTRA persona inició
// sesión en el mismo navegador mientras esta pestaña seguía abierta:
// sin este chequeo, la pantalla seguía mostrando el nombre de quien la
// abrió originalmente aunque las acciones ya se registraran a nombre de
// quien esté realmente autenticado en ese momento.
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

    // Acceso temporal de Soporte (ver lib/server/soporteTemporal.js): el
    // `role` que se manda al cliente es el EFECTIVO (ya calculado por
    // requireRole), así que cualquier chequeo de permiso del lado cliente
    // (hasAdminAccess, canAccessModule, etc.) trata a esta persona como
    // Soporte sin que haya que tocar esos chequeos uno por uno.
    // `baseRole` es el real, para mostrar "actuando como Soporte
    // (temporal)" en vez de esconder de qué rol partió.
    const tieneAccesoTemporal = !!auth.user.tempGrantExpiraEn;
    const pendiente = auth.user.baseRole !== ROLES.SOPORTE && !tieneAccesoTemporal
      ? await getPendingRequest(auth.supabase, user.username)
      : null;

    // Tutorial de bienvenida (ver TourGuide.jsx): consulta aparte y con
    // fail-open hacia "ya lo vio" — si la migración que agrega esta
    // columna todavía no se corrió, el SELECT de más arriba (que sí es
    // crítico para poder entrar a la app) no puede depender de esto.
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

// El usuario objetivo del cambio es SIEMPRE el de la sesión activa, nunca
// el `username` que venga en el body — de lo contrario cualquiera podría
// cambiar la contraseña o el avatar de otra cuenta con solo cambiar ese
// campo en la request.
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
