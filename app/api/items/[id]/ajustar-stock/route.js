import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { ROLES } from '@/lib/permissions';
import { nowChile } from '@/lib/helpers';
import { crearConCodigo } from '@/lib/server/nextCode';
import { registrarAuditoria } from '@/lib/server/auditoria';

// el stock no es una columna, es un cálculo en vivo sobre movimientos — así que
// "ajustar stock" crea un movimiento de Entrada/Salida por la diferencia, marcado
// como ajuste. no valida contra FMR/Picking Ticket como un despacho normal: acá
// la persona elige el stock final directo, nunca puede quedar negativo
export async function POST(req, { params }) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { id: itemId } = await params;
    const { nuevoStock, motivo } = await req.json();
    const supabase = auth.supabase;

    const nuevo = Number(nuevoStock);
    if (!Number.isFinite(nuevo) || nuevo < 0 || !Number.isInteger(nuevo)) {
      return NextResponse.json({ error: 'El nuevo stock debe ser un número entero mayor o igual a 0' }, { status: 400 });
    }
    const motivoLimpio = String(motivo || '').trim();
    if (!motivoLimpio) {
      return NextResponse.json({ error: 'El motivo del ajuste es obligatorio' }, { status: 400 });
    }

    const { data: item, error: itemErr } = await supabase.from('items').select('id').eq('id', itemId).maybeSingle();
    if (itemErr) throw new Error(itemErr.message);
    if (!item) return NextResponse.json({ error: 'El material no existe o fue eliminado' }, { status: 404 });

    const { data: movs, error: movsErr } = await supabase
      .from('movimientos')
      .select('tipo, cantidad')
      .eq('itemId', itemId);
    if (movsErr) throw new Error(movsErr.message);
    let stockActual = 0;
    for (const m of movs) stockActual += m.tipo === 'Entrada' ? Number(m.cantidad) : -Number(m.cantidad);

    const delta = nuevo - stockActual;
    if (delta === 0) {
      return NextResponse.json({ success: true, sinCambios: true, stockActual });
    }

    const usuario = auth.user.name || auth.user.username;
    const { fecha, hora } = nowChile();
    const tipo = delta > 0 ? 'Entrada' : 'Salida';
    const cantidad = Math.abs(delta);
    const detalle = `Ajuste de stock (de ${stockActual} a ${nuevo}) · ${motivoLimpio}`;

    const { codigo: movId } = await crearConCodigo(supabase, 'siguiente_id_movimiento', (candidato) =>
      supabase.from('movimientos').insert({
        id: candidato,
        itemId,
        fecha,
        hora,
        fechaHora: `${fecha} ${hora}`,
        tipo,
        cantidad,
        usuario,
        detalle,
        guia: '',
        ordenCompra: '',
        fmr: '',
        pickingTicket: '',
        fotoCount: 0,
      })
    );

    const { data: movimiento, error: selectErr } = await supabase.from('movimientos').select('*').eq('id', movId).single();
    if (selectErr) throw new Error(selectErr.message);

    await registrarAuditoria(supabase, usuario, 'Ajustó el stock de un material', `${itemId} · ${stockActual} → ${nuevo} · ${motivoLimpio}`);

    return NextResponse.json({ success: true, movimiento, stockAnterior: stockActual, stockNuevo: nuevo });
  } catch (err) {
    return serverError(err, 'No se pudo ajustar el stock.');
  }
}
