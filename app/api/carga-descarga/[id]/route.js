import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// única forma de deshacer un toque equivocado, el botón no pide confirmación
export async function DELETE(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['historial-actividad']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { error } = await auth.supabase.from('cargas_descargas_camion').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el registro de carga/descarga.');
  }
}
