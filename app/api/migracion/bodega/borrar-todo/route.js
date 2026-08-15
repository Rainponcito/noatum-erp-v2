import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

const PLACEHOLDER_MARCA = 'Creado automáticamente por la migración de bodega';

// TEMPORAL (diagnóstico): PostgrestError.message a veces es tan genérico
// como "Bad Request" — .details/.hint/.code suelen tener el motivo real.
// Arma un Error con TODO lo que Supabase mandó, etiquetado por paso, para
// no tener que adivinar cuál de las 7 consultas de acá abajo es la que
// falla sin acceso a los logs de Vercel.
function fail(paso, pgError) {
  const partes = [pgError.message, pgError.details, pgError.hint, pgError.code].filter(Boolean);
  throw new Error(`[${paso}] ${partes.join(' | ')}`);
}

// Deshace TODO lo que creó la migración de bodega (independiente del
// proyecto: leach pad, calderas, lo que sea) — para poder volver a
// correrla de cero ahora que filtra solo Leach Pad (ver
// lib/excel/bodegaMigracion.js). NUNCA toca una recepción/despacho/
// material cargado a mano por un operador — todo lo que borra se
// identifica por marcas que solo deja esta migración:
//   - recepciones: client_request_id que empieza con
//     'migracion-bodega-hr-entrada-'
//   - materiales creados junto a esas recepciones: linea_recepcion_id
//     apunta a una línea de esas recepciones
//   - materiales placeholder (Item Code sin ninguna entrada en el
//     Excel): observaciones con la marca de arriba y linea_recepcion_id
//     vacío
//   - movimientos de despacho migrados: el tag [MIG:...] que
//     app/api/migracion/bodega/salida/route.js deja en `detalle`
//
// Con dryRun=true (default) NO borra nada — solo cuenta qué tocaría,
// para revisar los números antes de confirmar.
export async function POST(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;

  try {
    const { dryRun = true } = await req.json().catch(() => ({}));
    const supabase = auth.supabase;

    const { data: recepciones, error: recErr } = await supabase
      .from('recepciones')
      .select('id, codigo')
      .like('client_request_id', 'migracion-bodega-hr-entrada-%');
    if (recErr) fail('1-recepciones', recErr);
    const recepcionIds = (recepciones || []).map((r) => r.id);

    const { data: lineas, error: lineasErr } = await supabase
      .from('recepcion_lineas')
      .select('id')
      .in('recepcion_id', recepcionIds.length ? recepcionIds : ['00000000-0000-0000-0000-000000000000']);
    if (lineasErr) fail('2-lineas', lineasErr);
    const lineaIds = (lineas || []).map((l) => l.id);

    const { data: itemsEntrada, error: itemsEntradaErr } = await supabase
      .from('items')
      .select('id, "codigoNoatum"')
      .in('linea_recepcion_id', lineaIds.length ? lineaIds : ['00000000-0000-0000-0000-000000000000']);
    if (itemsEntradaErr) fail('3-itemsEntrada', itemsEntradaErr);

    const { data: itemsPlaceholder, error: itemsPlaceholderErr } = await supabase
      .from('items')
      .select('id, "codigoNoatum"')
      .is('linea_recepcion_id', null)
      .ilike('observaciones', `%${PLACEHOLDER_MARCA}%`);
    if (itemsPlaceholderErr) fail('4-itemsPlaceholder', itemsPlaceholderErr);

    const itemIds = [...new Set([...(itemsEntrada || []), ...(itemsPlaceholder || [])].map((i) => i.id))];

    // Movimientos a borrar: los de Entrada de esos materiales (los creó
    // crear_recepcion junto con el material) MÁS cualquier movimiento
    // de despacho con el tag [MIG:...] — este último se busca por tag,
    // no por itemId, porque un despacho migrado pudo (por FIFO, ver
    // app/api/migracion/bodega/salida/route.js) descontar de un lote de
    // OTRO proyecto con el mismo Item Code: ese movimiento igual hay
    // que deshacerlo, pero el material de ese otro lote NO se toca.
    const { data: movsPorItem, error: movsItemErr } = await supabase
      .from('movimientos')
      .select('id, "itemId", tipo')
      .in('itemId', itemIds.length ? itemIds : ['00000000-0000-0000-0000-000000000000']);
    if (movsItemErr) fail('5-movsPorItem', movsItemErr);

    const { data: movsMigrados, error: movsMigErr } = await supabase
      .from('movimientos')
      .select('id, "itemId", tipo, detalle')
      .like('detalle', '%[MIG:%');
    if (movsMigErr) fail('6-movsMigrados', movsMigErr);

    const movIds = [...new Set([...(movsPorItem || []), ...(movsMigrados || [])].map((m) => m.id))];
    // Ítems que un despacho migrado tocó pero que NO son de la propia
    // migración (el caso FIFO cruzado de más arriba) — se listan para
    // que se vea en el dry-run, no se borran nunca.
    const itemIdsSet = new Set(itemIds);
    const itemsAjenosTocados = [...new Set(
      (movsMigrados || [])
        .filter((m) => m.itemId && !itemIdsSet.has(m.itemId))
        .map((m) => m.itemId)
    )];

    // protocolos_preservacion es ON DELETE RESTRICT — si algún material
    // de la migración tiene uno (no debería, la migración nunca marca
    // "requiere preservación"), no se puede borrar y hay que avisar en
    // vez de fallar a mitad de camino.
    const { data: protocolosBloqueando, error: protoErr } = await supabase
      .from('protocolos_preservacion')
      .select('id, item_id')
      .in('item_id', itemIds.length ? itemIds : ['00000000-0000-0000-0000-000000000000']);
    if (protoErr) fail('7-protocolos', protoErr);
    const itemIdsBloqueados = new Set((protocolosBloqueando || []).map((p) => p.item_id));
    const itemIdsBorrables = itemIds.filter((id) => !itemIdsBloqueados.has(id));

    const resumen = {
      recepciones: recepciones?.length || 0,
      lineas: lineaIds.length,
      materialesEntrada: itemsEntrada?.length || 0,
      materialesPlaceholder: itemsPlaceholder?.length || 0,
      materialesBloqueadosPorPreservacion: itemIdsBloqueados.size,
      movimientos: movIds.length,
      itemsAjenosTocadosPorDespachoMigrado: itemsAjenosTocados.length,
    };

    if (dryRun) {
      return NextResponse.json({ dryRun: true, resumen });
    }

    if (movIds.length) {
      const { error: delMovErr } = await supabase.from('movimientos').delete().in('id', movIds);
      if (delMovErr) fail('8-delete-movimientos', delMovErr);
    }

    if (itemIdsBorrables.length) {
      const { error: delItemsErr } = await supabase.from('items').delete().in('id', itemIdsBorrables);
      if (delItemsErr) fail('9-delete-items', delItemsErr);
    }

    if (recepcionIds.length) {
      // recepcion_lineas cae en cascada al borrar la recepción (ver
      // supabase/migrations/2026_recepciones_lineas_unidades.sql).
      const { error: delRecErr } = await supabase.from('recepciones').delete().in('id', recepcionIds);
      if (delRecErr) fail('10-delete-recepciones', delRecErr);
    }

    return NextResponse.json({ dryRun: false, resumen });
  } catch (err) {
    // TEMPORAL: se expone err.message acá (solo en este endpoint, solo
    // accesible por Soporte) para diagnosticar el error real que estaba
    // reportando el cliente sin detalle — revertir a serverError() puro
    // en cuanto se confirme arreglado.
    console.error(err);
    return NextResponse.json({ error: `No se pudo procesar la limpieza de la migración: ${err.message}` }, { status: 500 });
  }
}
