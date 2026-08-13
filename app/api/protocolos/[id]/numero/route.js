import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_NUMERO_EDIT_ROLES } from '@/lib/permissions';
import { nowChile } from '@/lib/helpers';

// Editar el número de protocolo — exclusivo de Admin, motivo obligatorio,
// valida duplicados, registra valor anterior/nuevo/usuario/fecha/hora.
export async function PATCH(req, { params }) {
  const auth = await requireRole(PROTOCOLO_NUMERO_EDIT_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { numeroNuevo, motivo } = await req.json();
    if (!numeroNuevo || !numeroNuevo.trim()) {
      return NextResponse.json({ error: 'El número nuevo es obligatorio' }, { status: 400 });
    }
    if (!motivo || !motivo.trim()) {
      return NextResponse.json({ error: 'El motivo es obligatorio' }, { status: 400 });
    }

    const supabase = auth.supabase;
    const { data: protocolo, error: protoErr } = await supabase
      .from('protocolos_preservacion')
      .select('id, numero_protocolo')
      .eq('id', id)
      .maybeSingle();
    if (protoErr) throw new Error(protoErr.message);
    if (!protocolo) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });

    const { data: dup, error: dupErr } = await supabase
      .from('protocolos_preservacion')
      .select('id')
      .eq('numero_protocolo', numeroNuevo.trim())
      .neq('id', id)
      .maybeSingle();
    if (dupErr) throw new Error(dupErr.message);
    if (dup) return NextResponse.json({ error: `El número ${numeroNuevo} ya está en uso por otro protocolo` }, { status: 409 });

    const now = new Date();
    const { fecha, hora } = nowChile(now);

    const { data: updated, error: updErr } = await supabase
      .from('protocolos_preservacion')
      .update({ numero_protocolo: numeroNuevo.trim(), updated_at: now.toISOString(), usuario_actualizacion: auth.user.name || auth.user.username })
      .eq('id', id)
      .select()
      .single();
    if (updErr) throw new Error(updErr.message);

    await supabase.from('protocolo_historial').insert({
      protocolo_id: id,
      tipo_evento: 'EDICION_NUMERO',
      campo: 'numero_protocolo',
      valor_anterior: protocolo.numero_protocolo,
      valor_nuevo: numeroNuevo.trim(),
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
