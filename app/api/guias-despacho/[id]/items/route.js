import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, hasAdminAccess } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Solo quien tomó la guía (o un Admin) puede tocar su checklist — evita
// que dos personas editen el mismo chequeo en paralelo sin darse cuenta.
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

// POST: agrega una fila al checklist de materiales de la guía.
export async function POST(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const guard = await assertPuedeEditar(auth.supabase, id, auth.user);
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const descripcion = String(body?.descripcion || '').trim();
    if (!descripcion) {
      return NextResponse.json({ error: 'La descripción del material es obligatoria' }, { status: 400 });
    }

    const { count } = await auth.supabase.from('guia_chequeo_items').select('id', { count: 'exact', head: true }).eq('guia_id', id);

    const { data, error } = await auth.supabase
      .from('guia_chequeo_items')
      .insert({
        guia_id: id,
        descripcion: descripcion.toUpperCase(),
        cantidad_esperada: body.cantidadEsperada != null ? Number(body.cantidadEsperada) : null,
        cantidad_verificada: body.cantidadVerificada != null ? Number(body.cantidadVerificada) : null,
        cumple: ['CUMPLE', 'NO_CUMPLE'].includes(body.cumple) ? body.cumple : 'SIN_MARCAR',
        observacion: body.observacion || null,
        orden: count || 0,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo agregar el material al chequeo.');
  }
}
