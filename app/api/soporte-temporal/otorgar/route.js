import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { nowChile } from '@/lib/helpers';
import { registrarAuditoria } from '@/lib/server/auditoria';
import { notifyGranteeOfGrant } from '@/lib/server/soporteTemporal';

const MAX_MINUTOS = 24 * 60; // tope de 24h — evita un "para siempre" por error de tipeo

// Otorga (o aprueba una solicitud pendiente) acceso temporal de Soporte.
// Restringido a `baseRole === SOPORTE` — nunca al rol efectivo, para que
// un acceso temporal no pueda usarse para prestarle acceso a un tercero
// ni para auto-renovarse.
export async function POST(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  if (auth.user.baseRole !== ROLES.SOPORTE) {
    return NextResponse.json({ error: 'Acceso denegado: solo Soporte otorga estos accesos' }, { status: 403 });
  }
  try {
    const { username, minutos } = await req.json();
    const target = (username || '').trim().toLowerCase();
    const mins = Number(minutos);
    if (!target) return NextResponse.json({ error: 'Falta el usuario' }, { status: 400 });
    if (!Number.isFinite(mins) || mins <= 0 || mins > MAX_MINUTOS) {
      return NextResponse.json({ error: `Los minutos deben ser un número entre 1 y ${MAX_MINUTOS}` }, { status: 400 });
    }

    const supabase = auth.supabase;
    const { data: targetUser, error: userErr } = await supabase
      .from('usuarios')
      .select('username, role')
      .eq('username', target)
      .maybeSingle();
    if (userErr) throw new Error(userErr.message);
    if (!targetUser) return NextResponse.json({ error: 'Ese usuario no existe' }, { status: 404 });
    if (targetUser.role === ROLES.SOPORTE) {
      return NextResponse.json({ error: 'Esa cuenta ya es Soporte' }, { status: 400 });
    }

    const otorgadoPor = auth.user.name || auth.user.username;
    const { fecha, hora } = nowChile();
    const expiraEn = new Date(Date.now() + mins * 60_000).toISOString();

    // Si hay una solicitud pendiente, se resuelve ESA fila (queda el
    // rastro de que fue a pedido). Si Soporte lo otorga sin que nadie lo
    // pidiera, o ya tenía un acceso activo (se está extendiendo/acortando
    // el tiempo), se actualiza esa fila en vez de crear una duplicada —
    // el índice único de la tabla no permite dos ACTIVO para la misma
    // persona.
    const { data: existente } = await supabase
      .from('soporte_temporal')
      .select('id, estado')
      .eq('username', target)
      .in('estado', ['SOLICITADO', 'ACTIVO'])
      .maybeSingle();

    const payload = {
      estado: 'ACTIVO',
      minutos: mins,
      expira_en: expiraEn,
      resuelto_por: otorgadoPor,
      resuelto_en: `${fecha} ${hora}`,
      aviso_enviado: false,
    };

    if (existente) {
      const { error } = await supabase.from('soporte_temporal').update(payload).eq('id', existente.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('soporte_temporal').insert({ username: target, ...payload });
      if (error) throw new Error(error.message);
    }

    await registrarAuditoria(supabase, otorgadoPor, 'Otorgó acceso temporal de Soporte', `${target} · ${mins} min`);
    await notifyGranteeOfGrant(supabase, target, mins);

    return NextResponse.json({ success: true, expiraEn });
  } catch (err) {
    return serverError(err, 'No se pudo otorgar el acceso.');
  }
}
