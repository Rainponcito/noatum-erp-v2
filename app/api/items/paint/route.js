import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { PAINT_PALETTE } from '@/lib/constants';
import { registrarAuditoria } from '@/lib/server/auditoria';

const VALID_COLORS = new Set(PAINT_PALETTE.map((c) => c.key));

// Bote de pintura de Materiales/Preservación: antes vivía solo en memoria
// del navegador (ver comentario histórico en PaintBucketButton.jsx) — acá
// se persiste para que se vea igual en todos los dispositivos, igual que
// cualquier otro campo del item. Un solo UPDATE en lote (no uno por
// item) porque pintar normalmente selecciona varias filas a la vez.
export async function PATCH(req) {
  const auth = await requireRole([ROLES.ADMIN, ROLES.OPERADOR, ROLES.PRESERVACION]);
  if (!auth.ok) return auth.response;
  try {
    const { ids, color } = await req.json();
    if (!Array.isArray(ids) || !ids.length) {
      return NextResponse.json({ error: 'No hay materiales seleccionados' }, { status: 400 });
    }
    if (color !== null && !VALID_COLORS.has(color)) {
      return NextResponse.json({ error: 'Color inválido' }, { status: 400 });
    }
    const { error } = await auth.supabase
      .from('items')
      .update({ paintColor: color })
      .in('id', ids);
    if (error) throw new Error(error.message);

    // Antes esta acción no quedaba en ningún lado — si un color pintado
    // desaparecía, no había forma de saber quién lo sacó ni cuándo. Se
    // registra en Auditoría (mismo criterio que ajustar stock/editar
    // movimiento) para que esa pregunta sí se pueda responder después.
    const usuario = auth.user.name || auth.user.username;
    const accion = color === null ? 'Quitó el color de materiales' : 'Pintó materiales';
    await registrarAuditoria(auth.supabase, usuario, accion, `${ids.length} material(es): ${ids.join(', ')}${color ? ` · color: ${color}` : ''}`).catch(() => {});

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo actualizar el color.');
  }
}
