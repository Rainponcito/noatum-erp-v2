import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES, hasAdminAccess } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

export async function PUT(req, { params }) {
  const auth = await requireRole([ROLES.ADMIN, ROLES.OPERADOR, ROLES.PRESERVACION]);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const form = await req.json();
    const supabase = auth.supabase;

    if (!String(form?.descripcion || '').trim()) {
      return NextResponse.json({ error: 'La descripción del material es obligatoria' }, { status: 400 });
    }

    const toUpper = (str) => (str ? String(str).toUpperCase().trim() : '');

    const { error } = await supabase
      .from('items')
      .update({
        descripcion: toUpper(form.descripcion),
        proveedor: toUpper(form.proveedor),
        tag: toUpper(form.tag),
        itemCode: toUpper(form.itemCode),
        unidad: toUpper(form.unidad),
        ubicacion: toUpper(form.ubicacion),
        custodia: toUpper(form.custodia),
        guia: toUpper(form.guia),
        ordenCompra: toUpper(form.ordenCompra),
        estado: form.estado,
        tipoResguardo: form.tipoResguardo || null,
        frecuencia: form.tipoResguardo ? form.frecuencia : '',
        observaciones: toUpper(form.observaciones),
      })
      .eq('id', id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo actualizar el material.');
  }
}

// Elimina las fotos (tabla legado `fotos`) que quedaron huérfanas de un
// tipo determinado: las que ya no tienen registro padre en `tablaRef`.
async function limpiarFotosHuerfanas(supabase, tipo, tablaRef) {
  const { data: rows, error } = await supabase.from(tablaRef).select('id');
  if (error) throw new Error(error.message);
  const ids = (rows || []).map((r) => r.id).filter(Boolean);

  let query = supabase.from('fotos').delete().eq('tipo', tipo);
  if (ids.length > 0) {
    query = query.not('recordId', 'in', `(${ids.join(',')})`);
  }
  const { error: delErr } = await query;
  if (delErr) throw new Error(delErr.message);
}

// Borra en R2 las evidencias/PDFs/firmas de los protocolos indicados
// antes de borrar sus filas — best-effort: si un objeto ya no existe o
// R2 falla puntualmente, no aborta el borrado del material por eso (el
// registro en base de datos es lo que de verdad importa conservar
// consistente, un objeto huérfano en R2 no rompe nada).
async function limpiarStorageProtocolos(supabase, protocoloIds) {
  if (!protocoloIds.length) return;
  const { deleteFromR2 } = await import('@/lib/storage/r2');

  const [{ data: evidencias }, { data: pdfs }, { data: aprobaciones }] = await Promise.all([
    supabase.from('protocolo_evidencias').select('object_key').in('protocolo_id', protocoloIds),
    supabase.from('protocolo_pdfs').select('object_key').in('protocolo_id', protocoloIds),
    supabase.from('protocolo_aprobaciones').select('firma_object_key').in('protocolo_id', protocoloIds),
  ]);

  const keys = [
    ...(evidencias || []).map((e) => e.object_key),
    ...(pdfs || []).map((p) => p.object_key),
    ...(aprobaciones || []).map((a) => a.firma_object_key),
  ].filter(Boolean);

  await Promise.all(keys.map((key) => deleteFromR2(key).catch(() => {})));
}

export async function DELETE(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS.items);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const supabase = auth.supabase;
    const body = await req.json().catch(() => ({}));
    const force = body?.force === true;

    // protocolos_preservacion.item_id es ON DELETE RESTRICT (ver
    // supabase/migrations/2026_sprint_maestro_protocolo_digital.sql) a
    // propósito: un protocolo es un registro auditable que nunca debería
    // desaparecer silenciosamente porque alguien borró el material. Se
    // verifica ANTES de tocar cualquier otra tabla, para no borrar
    // movimientos/ejecuciones y recién ahí fallar en el último paso.
    const { data: protocolos, error: protoErr } = await supabase
      .from('protocolos_preservacion')
      .select('id')
      .eq('item_id', id);
    if (protoErr) throw new Error(protoErr.message);

    if ((protocolos || []).length > 0) {
      if (!force) {
        return NextResponse.json(
          {
            error: `No se puede eliminar: este material tiene ${protocolos.length} protocolo(s) de preservación asociado(s). Un administrador debe revisar esos protocolos antes de poder eliminarlo.`,
            code: 'HAS_PROTOCOLOS',
          },
          { status: 409 }
        );
      }

      // Eliminación forzada: solo Admin, y solo de forma explícita (nunca
      // el camino por defecto) — borra también el/los protocolo(s) de
      // preservación asociados (evidencias, firmas, PDFs, historial) en
      // cascada. Es irreversible y se pierde ese historial de auditoría.
      if (!hasAdminAccess(auth.user.role)) {
        return NextResponse.json(
          { error: 'Solo un Administrador puede forzar la eliminación de un material con protocolos asociados.' },
          { status: 403 }
        );
      }

      const protocoloIds = protocolos.map((p) => p.id);
      await limpiarStorageProtocolos(supabase, protocoloIds);

      const { error: protoDelErr } = await supabase.from('protocolos_preservacion').delete().eq('item_id', id);
      if (protoDelErr) throw new Error(protoDelErr.message);
    }

    // Orden de borrado pensado para Postgres (a diferencia de SQLite, acá
    // las foreign keys SÍ se validan): primero se borran los movimientos y
    // ejecuciones que referencian al item, y recién al final el item —
    // que en cascada se lleva sus preservaciones y programas asociados
    // (constraints ON DELETE CASCADE definidos en supabase/schema.sql).
    const { error: movDelErr } = await supabase.from('movimientos').delete().eq('itemId', id);
    if (movDelErr) throw new Error(movDelErr.message);

    const { error: ejeDelErr } = await supabase.from('ejecuciones').delete().eq('itemId', id);
    if (ejeDelErr) throw new Error(ejeDelErr.message);

    // Fotos (tabla legado) relacionadas directamente al item, más las que
    // hayan quedado huérfanas de movimientos/ejecuciones ya eliminados.
    const { error: fotoItemErr } = await supabase
      .from('fotos')
      .delete()
      .eq('tipo', 'item')
      .eq('recordId', id);
    if (fotoItemErr) throw new Error(fotoItemErr.message);

    await limpiarFotosHuerfanas(supabase, 'movimiento', 'movimientos');
    await limpiarFotosHuerfanas(supabase, 'ejecucion', 'ejecuciones');

    const { error: itemDelErr } = await supabase.from('items').delete().eq('id', id);
    if (itemDelErr) throw new Error(itemDelErr.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el material.');
  }
}
