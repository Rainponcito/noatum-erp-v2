import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, hasAdminAccess } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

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

// PUT: completa/edita un par extra de N° de guía/camión.
export async function PUT(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id, numeroId } = await params;
    const guard = await assertPuedeEditar(auth.supabase, id, auth.user);
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const update = {};
    if (body.numeroGuia !== undefined) update.numero_guia = body.numeroGuia ? String(body.numeroGuia).trim().toUpperCase() : null;
    if (body.camion !== undefined) update.camion = body.camion ? String(body.camion).trim().toUpperCase() : null;

    const { data, error } = await auth.supabase
      .from('guia_numeros_extra')
      .update(update)
      .eq('id', numeroId)
      .eq('guia_id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo actualizar el N° de guía adicional.');
  }
}

// DELETE: quita un par extra (se agregó por error, por ejemplo).
export async function DELETE(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id, numeroId } = await params;
    const guard = await assertPuedeEditar(auth.supabase, id, auth.user);
    if (!guard.ok) return guard.response;

    const { error } = await auth.supabase.from('guia_numeros_extra').delete().eq('id', numeroId).eq('guia_id', id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el N° de guía adicional.');
  }
}
