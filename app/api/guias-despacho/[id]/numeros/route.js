import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, hasAdminAccess } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Mismo criterio que el checklist de materiales (ver items/route.js):
// solo quien tomó la guía (o un Admin) puede editar, y solo mientras
// sigue EN_PROCESO.
async function assertPuedeEditar(supabase, guiaId, user) {
  const { data: guia, error } = await supabase.from('guias_despacho').select('estado, tomada_por').eq('id', guiaId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!guia) return { ok: false, response: NextResponse.json({ error: 'Guía no encontrada' }, { status: 404 }) };
  if (guia.estado === 'FINALIZADO') {
    return { ok: false, response: NextResponse.json({ error: 'Esta guía ya fue finalizada.' }, { status: 409 }) };
  }
  const nombre = user.name || user.username;
  if (!hasAdminAccess(user.role) && guia.tomada_por !== nombre) {
    return { ok: false, response: NextResponse.json({ error: 'Solo quien tomó esta guía puede editar sus datos.' }, { status: 403 }) };
  }
  return { ok: true };
}

// POST: agrega un par extra de N° de guía/camión — un mismo chequeo
// puede cubrir más de una guía de despacho junta. Se crea vacío (los 2
// campos son opcionales) para que quede editable en el acto, mismo
// patrón que "+ Agregar" en otras partes de la app.
export async function POST(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const guard = await assertPuedeEditar(auth.supabase, id, auth.user);
    if (!guard.ok) return guard.response;

    const { count } = await auth.supabase.from('guia_numeros_extra').select('id', { count: 'exact', head: true }).eq('guia_id', id);

    const { data, error } = await auth.supabase
      .from('guia_numeros_extra')
      .insert({ guia_id: id, orden: count || 0 })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo agregar el N° de guía adicional.');
  }
}
