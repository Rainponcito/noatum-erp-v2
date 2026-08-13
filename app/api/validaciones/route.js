import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { registrarAuditoria } from '@/lib/server/auditoria';

// GET exige solo sesión: las reglas activas (ej. picking ticket
// obligatorio) las necesitan los formularios de cualquier rol. Las
// mutaciones son exclusivas de administrador — estas reglas controlan
// validaciones de negocio de todo el sistema.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { data: rows, error } = await auth.supabase.from('validaciones').select('*');
    if (error) throw error;
    return NextResponse.json(rows);
  } catch (err) {
    return serverError(err, 'No se pudieron obtener las reglas de validación.');
  }
}

export async function POST(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { id, valor, activo } = await req.json();
    if (!id) {
      return NextResponse.json({ error: 'Falta el ID de la regla' }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from('validaciones')
      .update({ valor: String(valor), activo: activo ? 1 : 0 })
      .eq('id', id);
    if (error) throw error;

    await registrarAuditoria(auth.supabase, auth.user.username, 'UPDATE_VALIDATION', `Configuración ${id} establecida a ${valor} (activo: ${activo})`);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo actualizar la regla de validación.');
  }
}

export async function PUT(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { id, nombre, modulo, tipo, valor, activo, descripcion } = await req.json();
    if (!id || !nombre || !modulo || !tipo) {
      return NextResponse.json({ error: 'Faltan campos requeridos' }, { status: 400 });
    }

    const supabase = auth.supabase;

    const { data: existing, error: existingErr } = await supabase
      .from('validaciones')
      .select('id')
      .eq('id', id);
    if (existingErr) throw existingErr;
    if (existing && existing.length > 0) {
      return NextResponse.json({ error: 'La regla con este ID ya existe' }, { status: 400 });
    }

    const { error: insertErr } = await supabase.from('validaciones').insert({
      id, nombre, modulo, tipo,
      valor: String(valor ?? ''),
      activo: activo ? 1 : 0,
      descripcion: descripcion || '',
    });
    if (insertErr) throw insertErr;

    await registrarAuditoria(supabase, auth.user.username, 'CREATE_VALIDATION', `Creada regla ${id}: ${nombre}`);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo crear la regla de validación.');
  }
}

export async function DELETE(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Falta el ID de la regla' }, { status: 400 });
    }

    const { error } = await auth.supabase.from('validaciones').delete().eq('id', id);
    if (error) throw error;

    await registrarAuditoria(auth.supabase, auth.user.username, 'DELETE_VALIDATION', `Eliminada regla ${id}`);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar la regla de validación.');
  }
}
