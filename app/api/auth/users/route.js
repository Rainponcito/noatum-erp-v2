import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { PRIMARY_ROLES, ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { hashPassword } from '@/lib/auth/password';
import { uploadToR2, parseDataUrl } from '@/lib/storage/r2';

// Sube el avatar de OTRA persona a R2 (mismo mecanismo que cada quien usa
// para su propia foto en /api/auth/profile) — acá el objectKey se arma
// con el username DESTINO, no el de quien está subiendo, porque es
// Soporte poniéndole la foto a otra cuenta.
async function guardarAvatar(avatarInput, targetUsername) {
  if (avatarInput === null || avatarInput === '') return null; // pidió sacar la foto
  if (!avatarInput.startsWith('data:')) return undefined; // no vino nada nuevo, no tocar
  const parsed = parseDataUrl(avatarInput);
  if (!parsed) {
    throw Object.assign(new Error('Formato de imagen inválido'), { status: 400 });
  }
  const { mimeType, buffer } = parsed;
  const ext = mimeType.split('/')[1] || 'png';
  const objectKey = `usuarios/${targetUsername}/avatar_${Date.now()}.${ext}`;
  return uploadToR2(buffer, objectKey, mimeType);
}

// Gestión de usuarios: exclusiva de Soporte (Admin ya no entra acá, a
// propósito — ver ONLY_SOPORTE). La sesión y el rol se releen siempre
// desde `usuarios` vía requireRole — nunca se confía en un rol que venga
// del cliente.
export async function GET() {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;
  try {
    const { data: users, error } = await auth.supabase
      .from('usuarios')
      .select('username, name, role, avatar, email, whatsapp');
    if (error) throw error;
    return NextResponse.json(users);
  } catch (err) {
    return serverError(err, 'No se pudo obtener la lista de usuarios.');
  }
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Formato E.164: + seguido de 8 a 15 dígitos (ej. +56912345678). Es el
// mismo formato que espera la API de WhatsApp de Twilio para el número
// de destino del código de verificación (ver lib/whatsapp/twilio.js).
const WHATSAPP_REGEX = /^\+\d{8,15}$/;

export async function POST(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;
  try {
    const { username, password, name, role, email, whatsapp, avatar } = await req.json();

    if (!username || !password || !name || !role || !email) {
      return NextResponse.json({ error: 'Todos los campos son obligatorios, incluido el correo electrónico.' }, { status: 400 });
    }
    // Mismo error recurrente que se corta en el frontend (cargar el
    // correo completo como username) — se revalida acá también porque el
    // username, a diferencia de otros campos, no se puede editar después
    // de creado.
    if (String(username).includes('@')) {
      return NextResponse.json({ error: 'El nombre de usuario no puede ser un correo electrónico. Usa algo corto, ej: j.perez.' }, { status: 400 });
    }
    if (String(password).length < 6) {
      return NextResponse.json({ error: 'La contraseña debe tener al menos 6 caracteres' }, { status: 400 });
    }
    if (!PRIMARY_ROLES.includes(role)) {
      return NextResponse.json({ error: `Rol inválido. Los únicos roles válidos son: ${PRIMARY_ROLES.join(', ')}` }, { status: 400 });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json({ error: 'Ingresa un correo electrónico válido.' }, { status: 400 });
    }
    const cleanWhatsapp = whatsapp ? String(whatsapp).trim() : null;
    if (cleanWhatsapp && !WHATSAPP_REGEX.test(cleanWhatsapp)) {
      return NextResponse.json({ error: 'El WhatsApp debe incluir el código de país, ej: +56912345678.' }, { status: 400 });
    }

    const cleanUsername = username.trim().toLowerCase();
    const supabase = auth.supabase;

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

    let avatarUrl;
    if (avatar) {
      avatarUrl = await guardarAvatar(avatar, cleanUsername);
    }

    const { error: insertError } = await supabase
      .from('usuarios')
      .insert({ username: cleanUsername, name: name.trim(), role, password: hashPassword(password), email: cleanEmail, whatsapp: cleanWhatsapp, avatar: avatarUrl || null });
    if (insertError) throw insertError;

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err.status === 400) return NextResponse.json({ error: err.message }, { status: 400 });
    return serverError(err, 'No se pudo crear el usuario.');
  }
}

export async function PUT(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;
  try {
    const { username, newUsername, name, role, password, email, whatsapp, avatar } = await req.json();

    if (!username) {
      return NextResponse.json({ error: 'El nombre de usuario es obligatorio' }, { status: 400 });
    }
    let cleanNewUsername;
    if (newUsername !== undefined) {
      cleanNewUsername = String(newUsername).trim().toLowerCase();
      if (!cleanNewUsername) {
        return NextResponse.json({ error: 'El nombre de usuario no puede quedar vacío.' }, { status: 400 });
      }
      // Mismo error recurrente que se corta al crear un usuario (cargar
      // el correo completo como username) — se revalida acá porque esta
      // es justamente la vía para corregir una cuenta que ya quedó mal
      // creada.
      if (cleanNewUsername.includes('@')) {
        return NextResponse.json({ error: 'El nombre de usuario no puede ser un correo electrónico. Usa algo corto, ej: j.perez.' }, { status: 400 });
      }
    }
    if (role !== undefined && !PRIMARY_ROLES.includes(role)) {
      return NextResponse.json({ error: `Rol inválido. Los únicos roles válidos son: ${PRIMARY_ROLES.join(', ')}` }, { status: 400 });
    }
    if (password && String(password).length < 6) {
      return NextResponse.json({ error: 'La contraseña debe tener al menos 6 caracteres' }, { status: 400 });
    }
    let cleanEmail;
    if (email !== undefined) {
      cleanEmail = String(email).trim().toLowerCase();
      if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
        return NextResponse.json({ error: 'Ingresa un correo electrónico válido.' }, { status: 400 });
      }
    }
    let cleanWhatsapp;
    if (whatsapp !== undefined) {
      cleanWhatsapp = whatsapp ? String(whatsapp).trim() : null;
      if (cleanWhatsapp && !WHATSAPP_REGEX.test(cleanWhatsapp)) {
        return NextResponse.json({ error: 'El WhatsApp debe incluir el código de país, ej: +56912345678.' }, { status: 400 });
      }
    }

    const cleanUsername = username.trim().toLowerCase();
    const supabase = auth.supabase;

    const { data: existing, error: existingError } = await supabase
      .from('usuarios')
      .select('username, email, role')
      .eq('username', cleanUsername);
    if (existingError) throw existingError;
    if (!existing || existing.length === 0) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });
    }

    if (cleanEmail) {
      const { data: existingEmail, error: existingEmailError } = await supabase
        .from('usuarios')
        .select('username')
        .ilike('email', cleanEmail)
        .neq('username', cleanUsername);
      if (existingEmailError) throw existingEmailError;
      if (existingEmail && existingEmail.length > 0) {
        return NextResponse.json({ error: 'Ese correo electrónico ya está registrado en otra cuenta.' }, { status: 400 });
      }
    }

    const renombrando = cleanNewUsername !== undefined && cleanNewUsername !== cleanUsername;
    if (renombrando) {
      const { data: existingUsername, error: existingUsernameError } = await supabase
        .from('usuarios')
        .select('username')
        .eq('username', cleanNewUsername);
      if (existingUsernameError) throw existingUsernameError;
      if (existingUsername && existingUsername.length > 0) {
        return NextResponse.json({ error: 'Ese nombre de usuario ya existe.' }, { status: 400 });
      }
    }

    const updatePayload = { name: name.trim(), role };
    if (renombrando) updatePayload.username = cleanNewUsername;
    if (password) updatePayload.password = hashPassword(password);
    if (email !== undefined) {
      updatePayload.email = cleanEmail || null;
      // Correo nuevo o distinto del que ya tenía -> el código de login
      // se manda a esa casilla, así que hay que volver a verificarla.
      if ((cleanEmail || null) !== (existing[0].email || null)) {
        updatePayload.otp_verificado = false;
      }
    }
    if (whatsapp !== undefined) updatePayload.whatsapp = cleanWhatsapp;
    if (avatar !== undefined) {
      const avatarUrl = await guardarAvatar(avatar, cleanUsername);
      if (avatarUrl !== undefined) updatePayload.avatar = avatarUrl;
    }

    const { error: updateError } = await supabase
      .from('usuarios')
      .update(updatePayload)
      .eq('username', cleanUsername);
    if (updateError) throw updateError;

    // Cambiar la contraseña o el rol de alguien y que la sesión que ya
    // tenía abierta en su celular/PC siga funcionando igual (con la
    // contraseña vieja o el rol viejo, según el caso) es el problema real
    // que se reportó acá — se fuerza a reingresar cerrando toda sesión
    // activa de esa cuenta, mismo mecanismo que ya usa "Cerrar todas las
    // sesiones" en Administración (tabla sesiones_activas + requireRole()
    // rechazando el token viejo en el próximo request). Cambios
    // cosméticos (nombre, correo, WhatsApp) no fuerzan reingreso — no
    // afectan cómo esa persona ya está autenticada.
    if (password || renombrando || (role !== undefined && role !== existing[0].role)) {
      const { error: revokeError } = await supabase
        .from('sesiones_activas')
        .update({ revoked_at: new Date().toISOString() })
        .eq('username', cleanUsername)
        .is('revoked_at', null);
      if (revokeError) console.error('[Usuarios] No se pudieron cerrar las sesiones activas tras el cambio:', revokeError.message);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err.status === 400) return NextResponse.json({ error: err.message }, { status: 400 });
    return serverError(err, 'No se pudo actualizar el usuario.');
  }
}

export async function DELETE(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const username = searchParams.get('username');

    if (!username) {
      return NextResponse.json({ error: 'El nombre de usuario es obligatorio' }, { status: 400 });
    }

    const cleanUsername = username.trim().toLowerCase();

    // Nunca permitir que un admin se borre a sí mismo (dejaría el sistema
    // sin sesión administrativa activa) — revalidado en servidor, no solo
    // en la UI.
    if (cleanUsername === auth.user.username.trim().toLowerCase()) {
      return NextResponse.json({ error: 'No puedes eliminar tu propio usuario actual.' }, { status: 400 });
    }

    const { error } = await auth.supabase.from('usuarios').delete().eq('username', cleanUsername);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el usuario.');
  }
}
