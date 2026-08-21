import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';

// listado para el panel de Soporte. exige baseRole, no el efectivo: alguien
// con acceso temporal no debe poder ver ni administrar estos accesos
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  if (auth.user.baseRole !== ROLES.SOPORTE) {
    return NextResponse.json({ error: 'Acceso denegado: solo Soporte administra estos accesos' }, { status: 403 });
  }
  try {
    const { data, error } = await auth.supabase
      .from('soporte_temporal')
      .select('*')
      .in('estado', ['SOLICITADO', 'ACTIVO'])
      .order('solicitado_en', { ascending: false });
    if (error) throw new Error(error.message);
    return NextResponse.json({ items: data || [] });
  } catch (err) {
    return serverError(err, 'No se pudo cargar los accesos temporales.');
  }
}
