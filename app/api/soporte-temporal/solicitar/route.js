import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { registrarAuditoria } from '@/lib/server/auditoria';
import { notifySoporteOfRequest } from '@/lib/server/soporteTemporal';

// Cualquier cuenta con sesión puede pedir acceso temporal de Soporte —
// la decisión de otorgarlo o no queda en Soporte (ver /otorgar y
// /rechazar). Se usa el rol de BASE para las validaciones de acá (nunca
// tendría sentido "pedir" algo que ya se tiene, sea real o temporal).
export async function POST(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { motivo } = await req.json().catch(() => ({}));
    const { baseRole, username, name } = auth.user;

    if (baseRole === ROLES.SOPORTE) {
      return NextResponse.json({ error: 'Tu cuenta ya es Soporte' }, { status: 400 });
    }
    if (auth.user.tempGrantExpiraEn) {
      return NextResponse.json({ error: 'Ya tenés acceso temporal de Soporte activo' }, { status: 400 });
    }

    const supabase = auth.supabase;
    const { data: existente } = await supabase
      .from('soporte_temporal')
      .select('id')
      .eq('username', username)
      .eq('estado', 'SOLICITADO')
      .maybeSingle();
    if (existente) {
      return NextResponse.json({ error: 'Ya tenés una solicitud pendiente' }, { status: 400 });
    }

    const motivoLimpio = (motivo || '').toString().trim().slice(0, 300) || null;
    const { error } = await supabase.from('soporte_temporal').insert({
      username,
      estado: 'SOLICITADO',
      motivo: motivoLimpio,
    });
    if (error) throw new Error(error.message);

    await registrarAuditoria(supabase, name || username, 'Pidió acceso temporal de Soporte', motivoLimpio || '—');
    await notifySoporteOfRequest(supabase, name || username, motivoLimpio);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo enviar la solicitud.');
  }
}
