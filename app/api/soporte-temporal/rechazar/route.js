import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { nowChile } from '@/lib/helpers';
import { registrarAuditoria } from '@/lib/server/auditoria';
import { notifyRequesterRejected } from '@/lib/server/soporteTemporal';

// Rechaza una solicitud pendiente. Restringido a baseRole === SOPORTE,
// mismo criterio que /otorgar.
export async function POST(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  if (auth.user.baseRole !== ROLES.SOPORTE) {
    return NextResponse.json({ error: 'Acceso denegado: solo Soporte administra estos accesos' }, { status: 403 });
  }
  try {
    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: 'Falta el id de la solicitud' }, { status: 400 });

    const supabase = auth.supabase;
    const { data: solicitud, error: getErr } = await supabase
      .from('soporte_temporal')
      .select('id, username, estado')
      .eq('id', id)
      .maybeSingle();
    if (getErr) throw new Error(getErr.message);
    if (!solicitud || solicitud.estado !== 'SOLICITADO') {
      return NextResponse.json({ error: 'Esa solicitud ya no está pendiente' }, { status: 400 });
    }

    const resueltoPor = auth.user.name || auth.user.username;
    const { fecha, hora } = nowChile();
    const { error } = await supabase
      .from('soporte_temporal')
      .update({ estado: 'RECHAZADO', resuelto_por: resueltoPor, resuelto_en: `${fecha} ${hora}` })
      .eq('id', id);
    if (error) throw new Error(error.message);

    await registrarAuditoria(supabase, resueltoPor, 'Rechazó una solicitud de acceso temporal de Soporte', solicitud.username);
    await notifyRequesterRejected(supabase, solicitud.username);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo rechazar la solicitud.');
  }
}
