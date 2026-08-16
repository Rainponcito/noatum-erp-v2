import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { nowChile } from '@/lib/helpers';
import { registrarAuditoria } from '@/lib/server/auditoria';

// Corta ANTES de tiempo un acceso temporal ya activo. Restringido a
// baseRole === SOPORTE. Alcanza con cambiar el estado — requireRole()
// exige estado ACTIVO además de expira_en > now(), así que deja de
// funcionar apenas se guarda esto, sin depender de ningún barrido.
export async function POST(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  if (auth.user.baseRole !== ROLES.SOPORTE) {
    return NextResponse.json({ error: 'Acceso denegado: solo Soporte administra estos accesos' }, { status: 403 });
  }
  try {
    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: 'Falta el id del acceso' }, { status: 400 });

    const supabase = auth.supabase;
    const { data: grant, error: getErr } = await supabase
      .from('soporte_temporal')
      .select('id, username, estado')
      .eq('id', id)
      .maybeSingle();
    if (getErr) throw new Error(getErr.message);
    if (!grant || grant.estado !== 'ACTIVO') {
      return NextResponse.json({ error: 'Ese acceso ya no está activo' }, { status: 400 });
    }

    const resueltoPor = auth.user.name || auth.user.username;
    const { fecha, hora } = nowChile();
    const { error } = await supabase
      .from('soporte_temporal')
      .update({ estado: 'REVOCADO', resuelto_por: resueltoPor, resuelto_en: `${fecha} ${hora}` })
      .eq('id', id);
    if (error) throw new Error(error.message);

    await registrarAuditoria(supabase, resueltoPor, 'Revocó un acceso temporal de Soporte', grant.username);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo revocar el acceso.');
  }
}
