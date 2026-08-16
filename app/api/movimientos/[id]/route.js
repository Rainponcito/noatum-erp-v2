import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';
import { registrarAuditoria } from '@/lib/server/auditoria';

// Guarda una copia completa de la fila de `movimientos` ANTES de editarla
// o borrarla — es el respaldo real ("por si pasa cualquier cosa") del que
// se podría reconstruir un movimiento borrado por error o mala intención,
// ya que hoy DELETE lo elimina para siempre sin dejar rastro. Ver
// supabase/migrations/2026_movimientos_backup.sql.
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

    // Corregir la fecha de un movimiento mal cargado — nunca se confía en
    // el formato que ya validó el cliente (MovimientoTipoView.jsx), se
    // vuelve a validar acá con la misma regla estricta AAAA-MM-DD.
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

    // Actualización parcial de verdad: solo se tocan los campos que
    // vinieron en la request. Antes, un update que no incluía `cantidad`
    // (ej. editar solo la guía desde el modo Excel) la pisaba con 0 y
    // corrompía el stock del material en silencio.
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

    // Cambiar la cantidad de un despacho ya registrado saltaba todas las
    // validaciones de stock que sí corren al CREAR uno (POST más abajo en
    // este mismo archivo) — se podía editar un despacho de 5 a 5000 desde
    // la grilla tipo Excel y el stock quedaba negativo sin ningún aviso,
    // aunque "permitir stock negativo" estuviera desactivado.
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

// Eliminar un movimiento es irreversible para el negocio (una recepción o
// despacho real deja de existir) — a diferencia de editarlo, se restringe
// a Administrador únicamente, no a todo el que tenga acceso a Movimientos.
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

    // Si esta Entrada era el único movimiento del material (nada más lo
    // justifica: ni otra entrada que lo reabasteció, ni un despacho que ya
    // se hizo con él), el material tampoco tiene motivo para seguir
    // apareciendo en Materiales — se borra en cadena, igual que borrar el
    // material desde Materiales ya borra sus movimientos. Si tiene un
    // protocolo de preservación asociado (ON DELETE RESTRICT a propósito,
    // ver items/[id]/route.js) se deja el material como está: ese registro
    // de auditoría nunca debe desaparecer solo porque se borró un
    // movimiento.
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
