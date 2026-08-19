import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { PAINT_PALETTE } from '@/lib/constants';
import { registrarAuditoria } from '@/lib/server/auditoria';

const VALID_COLORS = new Set(PAINT_PALETTE.map((c) => c.key));

// Bote de pintura de Recepciones/Despachos/Movimientos — mismo criterio
// que /api/items/paint (ver ese archivo para el porqué).
export async function PATCH(req) {
  const auth = await requireRole(MODULE_ACCESS.movimientos);
  if (!auth.ok) return auth.response;
  try {
    const { ids, color } = await req.json();
    if (!Array.isArray(ids) || !ids.length) {
      return NextResponse.json({ error: 'No hay movimientos seleccionados' }, { status: 400 });
    }
    if (color !== null && !VALID_COLORS.has(color)) {
      return NextResponse.json({ error: 'Color inválido' }, { status: 400 });
    }
    const { error } = await auth.supabase
      .from('movimientos')
      .update({ paintColor: color })
      .in('id', ids);
    if (error) throw new Error(error.message);

    // Mismo motivo que /api/items/paint: sin esto, un color que
    // desaparece no tiene forma de rastrearse después.
    const usuario = auth.user.name || auth.user.username;
    const accion = color === null ? 'Quitó el color de movimientos' : 'Pintó movimientos';
    await registrarAuditoria(auth.supabase, usuario, accion, `${ids.length} movimiento(s): ${ids.join(', ')}${color ? ` · color: ${color}` : ''}`).catch(() => {});

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo actualizar el color.');
  }
}
