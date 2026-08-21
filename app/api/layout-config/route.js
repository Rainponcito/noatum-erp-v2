import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

const ROW_ID = 'global';

// una sola fila compartida por todo el equipo, no preferencia personal.
// si la tabla o la fila 'global' no existen, GET devuelve arrays vacíos
// y el frontend cae al orden por defecto sin romperse.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { data, error } = await auth.supabase
      .from('layout_config')
      .select('nav_order, quick_access_order')
      .eq('id', ROW_ID)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return NextResponse.json({
      navOrder: data?.nav_order || [],
      quickAccessOrder: data?.quick_access_order || [],
    });
  } catch (err) {
    return serverError(err, 'No se pudo obtener el orden de la interfaz.');
  }
}

// exclusivo Soporte: afecta a todo el equipo de una
export async function PUT(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;
  try {
    const { navOrder, quickAccessOrder } = await req.json();
    const update = { id: ROW_ID, updated_at: new Date().toISOString(), updated_by: auth.user.username };
    if (Array.isArray(navOrder)) update.nav_order = navOrder;
    if (Array.isArray(quickAccessOrder)) update.quick_access_order = quickAccessOrder;

    const { error } = await auth.supabase.from('layout_config').upsert(update, { onConflict: 'id' });
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo guardar el orden de la interfaz.');
  }
}
