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
    return { ok: false, response: NextResponse.json({ error: 'Solo quien tomó esta guía puede editar su chequeo.' }, { status: 403 }) };
  }
  return { ok: true };
}

// PUT: actualiza una fila del checklist (marcar cumple/no cumple,
// cantidad verificada, observación).
export async function PUT(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id, itemId } = await params;
    const guard = await assertPuedeEditar(auth.supabase, id, auth.user);
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const update = {};
    if (body.descripcion !== undefined) update.descripcion = String(body.descripcion).trim().toUpperCase();
    if (body.cantidadEsperada !== undefined) update.cantidad_esperada = body.cantidadEsperada != null ? Number(body.cantidadEsperada) : null;
    if (body.cantidadVerificada !== undefined) update.cantidad_verificada = body.cantidadVerificada != null ? Number(body.cantidadVerificada) : null;
    if (body.cumple !== undefined && ['CUMPLE', 'NO_CUMPLE', 'SIN_MARCAR'].includes(body.cumple)) update.cumple = body.cumple;
    if (body.observacion !== undefined) update.observacion = body.observacion || null;

    const { data, error } = await auth.supabase
      .from('guia_chequeo_items')
      .update(update)
      .eq('id', itemId)
      .eq('guia_id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo actualizar el material del chequeo.');
  }
}

// DELETE: quita una fila del checklist (se agregó por error, por ejemplo).
export async function DELETE(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id, itemId } = await params;
    const guard = await assertPuedeEditar(auth.supabase, id, auth.user);
    if (!guard.ok) return guard.response;

    const { error } = await auth.supabase.from('guia_chequeo_items').delete().eq('id', itemId).eq('guia_id', id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el material del chequeo.');
  }
}
