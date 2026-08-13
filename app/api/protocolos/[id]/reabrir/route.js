import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_REOPEN_ROLES } from '@/lib/permissions';
import { nowChile } from '@/lib/helpers';

// Reabrir un protocolo FINALIZADO/APROBADO — exclusivo de Admin, motivo
// obligatorio, queda registrado en el historial de auditoría.
export async function POST(req, { params }) {
  const auth = await requireRole(PROTOCOLO_REOPEN_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { motivo } = await req.json();
    if (!motivo || !motivo.trim()) {
      return NextResponse.json({ error: 'El motivo de reapertura es obligatorio' }, { status: 400 });
    }

    const supabase = auth.supabase;
    const { data: protocolo, error: protoErr } = await supabase
      .from('protocolos_preservacion')
      .select('id, estado')
      .eq('id', id)
      .maybeSingle();
    if (protoErr) throw new Error(protoErr.message);
    if (!protocolo) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });
    if (!['FINALIZADO', 'APROBADO'].includes(protocolo.estado)) {
      return NextResponse.json({ error: 'Solo se pueden reabrir protocolos finalizados o aprobados' }, { status: 409 });
    }

    const now = new Date();
    const { fecha, hora } = nowChile(now);

    const { data: updated, error: updErr } = await supabase
      .from('protocolos_preservacion')
      .update({ estado: 'REABIERTO', updated_at: now.toISOString(), usuario_actualizacion: auth.user.name || auth.user.username })
      .eq('id', id)
      .select()
      .single();
    if (updErr) throw new Error(updErr.message);

    await supabase.from('protocolo_historial').insert({
      protocolo_id: id,
      tipo_evento: 'REAPERTURA',
      valor_anterior: protocolo.estado,
      valor_nuevo: 'REABIERTO',
      motivo: motivo.trim(),
      usuario: auth.user.name || auth.user.username,
      fecha,
      hora,
    });

    return NextResponse.json(updated);
  } catch (err) {
    return serverError(err);
  }
}
