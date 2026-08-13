import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

const MANAGE_ROLES = [ROLES.ADMIN, ROLES.PRESERVACION];

export async function PATCH(req, { params }) {
  const auth = await requireRole(MANAGE_ROLES);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { nombre, marca, modelo, numero_serie, numero_certificado, fecha_calibracion, activo } = await req.json();

    const updates = { updated_at: new Date().toISOString() };
    if (nombre !== undefined) {
      if (!String(nombre).trim()) {
        return NextResponse.json({ error: 'El nombre del instrumento es obligatorio.' }, { status: 400 });
      }
      updates.nombre = String(nombre).trim();
    }
    if (marca !== undefined) updates.marca = marca?.trim() || null;
    if (modelo !== undefined) updates.modelo = modelo?.trim() || null;
    if (numero_serie !== undefined) updates.numero_serie = numero_serie?.trim() || null;
    if (numero_certificado !== undefined) updates.numero_certificado = numero_certificado?.trim() || null;
    if (fecha_calibracion !== undefined) updates.fecha_calibracion = fecha_calibracion || null;
    if (activo !== undefined) updates.activo = Boolean(activo);

    const { data, error } = await auth.supabase
      .from('instrumentos_catalogo')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'Ya existe un instrumento con ese nombre y número de serie.' }, { status: 409 });
      }
      throw error;
    }

    return NextResponse.json({ instrumento: data });
  } catch (err) {
    return serverError(err, 'No se pudo actualizar el instrumento.');
  }
}

// Baja lógica (activo = false), nunca DELETE físico: un instrumento ya
// usado en protocolos finalizados no puede desaparecer del historial —
// solo dejar de aparecer como opción para protocolos nuevos.
export async function DELETE(req, { params }) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { error } = await auth.supabase
      .from('instrumentos_catalogo')
      .update({ activo: false, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo dar de baja el instrumento.');
  }
}
