import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Borra un registro puntual del historial de reubicaciones — solo afecta
// el historial/el avance por turno, nunca la ubicación actual del
// material (esa ya quedó aplicada en `items.ubicacion` al momento del
// cambio, este borrado no la revierte).
export async function DELETE(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['historial-actividad']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { error } = await auth.supabase.from('cambios_ubicacion').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el registro de reubicación.');
  }
}
