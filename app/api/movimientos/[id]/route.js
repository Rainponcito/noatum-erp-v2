import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';
import { registrarAuditoria } from '@/lib/server/auditoria';

// respaldo de la fila antes de editar/borrar, DELETE la elimina para siempre sin esto
async function respaldarMovimiento(supabase, movimiento, accion, usuario) {
  const { fecha, hora } = nowChile();
  const { error } = await supabase.from('movimientos_backup').insert({
    movimiento_id: movimiento.id,
    accion,
    datos: movimiento,
    usuario,
    fecha,
    hora,
  });
  if (error) throw new Error(error.message);
}

export async function PUT(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS.movimientos);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const form = await req.json();
    const supabase = auth.supabase;

    if (form.cantidad !== undefined) {
      const cant = Number(form.cantidad);
      if (isNaN(cant) || cant <= 0) {
        return NextResponse.json({ error: 'La cantidad debe ser un número positivo' }, { status: 400 });
      }
    }

    if (form.fecha !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(form.fecha)) {
        return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
      }
      const [y, m, d] = form.fecha.split('-').map(Number);
      const asDate = new Date(Date.UTC(y, m - 1, d));
      const valid = asDate.getUTCFullYear() === y && asDate.getUTCMonth() === m - 1 && asDate.getUTCDate() === d;
      if (!valid) {
        return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
      }
    }

    // ojo: solo se tocan los campos presentes en el body, si no cantidad queda en 0 y rompe el stock
    const updatePayload = {};
    for (const key of ['guia', 'ordenCompra', 'fmr', 'pickingTicket']) {
      if (form[key] !== undefined) updatePayload[key] = form[key] || null;
    }
    if (form.detalle !== undefined) updatePayload.detalle = form.detalle || '';
    if (form.cantidad !== undefined) updatePayload.cantidad = Number(form.cantidad);
    if (form.fecha !== undefined) updatePayload.fecha = form.fecha;

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No se indicó ningún campo para actualizar' }, { status: 400 });
    }

    const usuario = auth.user.name || auth.user.username;
    const { data: actual, error: getErr } = await supabase.from('movimientos').select('*').eq('id', id).maybeSingle();
    if (getErr) throw new Error(getErr.message);
    if (!actual) return NextResponse.json({ error: 'El movimiento no existe o ya fue eliminado' }, { status: 404 });

    // editar la cantidad de un despacho saltaba las validaciones de stock del POST
    if (updatePayload.cantidad !== undefined && actual.tipo === 'Salida') {
      const { data: rules, error: rulesErr } = await supabase.from('validaciones').select('id, valor, activo');
      if (rulesErr) throw new Error(rulesErr.message);
      const allowNegativeRule = rules.find((r) => r.id === 'allow_negative_stock');
      const allowNegative = allowNegativeRule && allowNegativeRule.activo === 1 && allowNegativeRule.valor === 'true';
      if (!allowNegative) {
        const { data: movs, error: movsErr } = await supabase
          .from('movimientos')
          .select('id, tipo, cantidad')
          .eq('itemId', actual.itemId);
        if (movsErr) throw new Error(movsErr.message);
        let stockSinEsteMovimiento = 0;
        for (const m of movs) {
          if (m.id === id) continue; // excluye el valor VIEJO de este mismo movimiento
          stockSinEsteMovimiento += m.tipo === 'Entrada' ? m.cantidad : -m.cantidad;
        }
        const stockResultante = stockSinEsteMovimiento - updatePayload.cantidad;
        if (stockResultante < 0) {
          return NextResponse.json(
            { error: `Con esa cantidad el stock quedaría en ${stockResultante} (disponible sin este movimiento: ${stockSinEsteMovimiento})` },
            { status: 400 }
          );
        }
      }
    }

    await respaldarMovimiento(supabase, actual, 'UPDATE', usuario);

    const { error } = await supabase
      .from('movimientos')
      .update(updatePayload)
      .eq('id', id);
    if (error) throw new Error(error.message);

    await registrarAuditoria(supabase, usuario, 'Editó un movimiento', `${id} · ${Object.keys(updatePayload).join(', ')}`);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo actualizar el movimiento.');
  }
}

// borrar es irreversible para el negocio, por eso solo Admin (editar sí lo puede cualquiera con acceso)
export async function DELETE(req, { params }) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const supabase = auth.supabase;
    const usuario = auth.user.name || auth.user.username;

    const { data: actual, error: getErr } = await supabase.from('movimientos').select('*').eq('id', id).maybeSingle();
    if (getErr) throw new Error(getErr.message);
    if (!actual) return NextResponse.json({ error: 'El movimiento no existe o ya fue eliminado' }, { status: 404 });
    await respaldarMovimiento(supabase, actual, 'DELETE', usuario);

    const { error: movErr } = await supabase.from('movimientos').delete().eq('id', id);
    if (movErr) throw new Error(movErr.message);

    const { error: fotoErr } = await supabase.from('fotos').delete().eq('recordId', id);
    if (fotoErr) throw new Error(fotoErr.message);

    const { error: evidErr } = await supabase.from('evidencias').delete().eq('recordId', id);
    if (evidErr) throw new Error(evidErr.message);

    // si era la única Entrada del material, se borra también en cadena — salvo que
    // tenga protocolo de preservación asociado (RESTRICT, ver items/[id]/route.js)
    let itemTambienEliminado = false;
    if (actual.tipo === 'Entrada' && actual.itemId) {
      const { count: movsRestantes, error: countErr } = await supabase
        .from('movimientos')
        .select('id', { count: 'exact', head: true })
        .eq('itemId', actual.itemId);
      if (countErr) throw new Error(countErr.message);

      if (!movsRestantes) {
        const { data: protocolos, error: protoErr } = await supabase
          .from('protocolos_preservacion')
          .select('id')
          .eq('item_id', actual.itemId);
        if (protoErr) throw new Error(protoErr.message);

        if (!(protocolos || []).length) {
          const { error: ejeDelErr } = await supabase.from('ejecuciones').delete().eq('itemId', actual.itemId);
          if (ejeDelErr) throw new Error(ejeDelErr.message);

          const { error: fotoItemErr } = await supabase.from('fotos').delete().eq('tipo', 'item').eq('recordId', actual.itemId);
          if (fotoItemErr) throw new Error(fotoItemErr.message);

          const { error: itemDelErr } = await supabase.from('items').delete().eq('id', actual.itemId);
          if (itemDelErr) throw new Error(itemDelErr.message);

          itemTambienEliminado = true;
        }
      }
    }

    await registrarAuditoria(
      supabase, usuario, 'Eliminó un movimiento',
      `${id} · ${actual.tipo || ''} · cantidad ${actual.cantidad ?? '—'} · ${actual.detalle || ''}${itemTambienEliminado ? ' · material sin más movimientos, eliminado también' : ''} — copia completa guardada en movimientos_backup`
    );

    return NextResponse.json({ success: true, itemTambienEliminado, itemId: itemTambienEliminado ? actual.itemId : null });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el movimiento.');
  }
}
