import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { crearConCodigo } from '@/lib/server/nextCode';

function normalizarCodigo(v) {
  return String(v || '').trim().toUpperCase().replace(/\s+/g, '');
}

// Migración masiva de bodega — fase Salida: crea despachos reales
// (inserta en `movimientos`, mismo criterio que POST /api/movimientos)
// a partir de filas ya parseadas. A diferencia de Entrada, acá no hay
// un RPC existente que sirva tal cual: cada fila del Excel legado solo
// trae el Item Code, no a qué lote/ítem específico pertenece — cada
// línea migrada en la fase Entrada es su propio material (itemCode
// nunca fue clave única, ver supabase/schema.sql), así que hay que
// decidir de cuál se descuenta. Se usa FIFO: el lote migrado más
// antiguo con stock disponible primero — mismo criterio que ya se
// simuló en el dry-run (bodegaMigracion.js#simularMigracion), pero acá
// contra el stock YA migrado de verdad, no una simulación.
//
// IMPORTANTE — a diferencia de Entrada, esta fase NO es idempotente: no
// hay forma de detectar "esta fila específica ya se migró" si se corre
// el mismo lote dos veces (crearía despachos duplicados). Correr
// siempre DESPUÉS de que la fase Entrada haya terminado, y evitar
// reenviar un lote que ya devolvió éxito.
export async function POST(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;

  try {
    const { filas } = await req.json();
    if (!Array.isArray(filas) || !filas.length) {
      return NextResponse.json({ error: 'No se recibieron filas para procesar' }, { status: 400 });
    }

    // Se lee TODO items + movimientos una sola vez por lote (no por
    // fila) — con algunos miles de filas totales esto sigue siendo
    // barato, y evita cientos de consultas separadas dentro del mismo
    // lote.
    const { data: items, error: itemsErr } = await auth.supabase
      .from('items')
      .select('id, "itemCode"');
    if (itemsErr) throw new Error(itemsErr.message);

    const { data: movs, error: movsErr } = await auth.supabase
      .from('movimientos')
      .select('"itemId", tipo, cantidad, fecha');
    if (movsErr) throw new Error(movsErr.message);

    const stockPorItem = new Map();
    const fechaEntradaPorItem = new Map();
    for (const m of movs) {
      const actual = stockPorItem.get(m.itemId) || 0;
      stockPorItem.set(m.itemId, actual + (m.tipo === 'Entrada' ? m.cantidad : -m.cantidad));
      if (m.tipo === 'Entrada' && !fechaEntradaPorItem.has(m.itemId)) fechaEntradaPorItem.set(m.itemId, m.fecha);
    }

    const lotesPorCodigo = new Map();
    for (const it of items) {
      const codigo = normalizarCodigo(it.itemCode);
      if (!codigo) continue;
      const restante = stockPorItem.get(it.id) || 0;
      if (restante <= 0) continue;
      if (!lotesPorCodigo.has(codigo)) lotesPorCodigo.set(codigo, []);
      lotesPorCodigo.get(codigo).push({ itemId: it.id, fecha: fechaEntradaPorItem.get(it.id) || '', restante });
    }
    for (const lotes of lotesPorCodigo.values()) lotes.sort((a, b) => a.fecha.localeCompare(b.fecha));

    const resultados = [];
    for (const fila of filas) {
      const codigo = normalizarCodigo(fila.itemCode);
      let pendiente = Number(fila.cantidad) || 0;
      const lotes = lotesPorCodigo.get(codigo) || [];
      const asignaciones = [];
      for (const lote of lotes) {
        if (pendiente <= 0) break;
        if (lote.restante <= 0) continue;
        const usar = Math.min(lote.restante, pendiente);
        lote.restante -= usar;
        pendiente -= usar;
        asignaciones.push({ itemId: lote.itemId, cantidad: usar });
      }

      if (!asignaciones.length) {
        resultados.push({ ok: false, fila, error: 'Sin stock migrado disponible para este Item Code.' });
        continue;
      }

      const detalle = `Despacho (migración) · PT ${fila.pickingTicket || '—'} · FMR ${fila.fmr || '—'}${fila.observaciones ? ` · ${fila.observaciones}` : ''}`;
      let insercionFallo = null;
      for (const asign of asignaciones) {
        try {
          await crearConCodigo(auth.supabase, 'siguiente_id_movimiento', (candidato) =>
            auth.supabase.from('movimientos').insert({
              id: candidato,
              itemId: asign.itemId,
              fecha: fila.fecha,
              hora: '00:00:00',
              fechaHora: `${fila.fecha} 00:00:00`,
              tipo: 'Salida',
              cantidad: asign.cantidad,
              usuario: fila.retiradoPor || 'Migración de datos',
              detalle,
              guia: '',
              ordenCompra: '',
              fmr: fila.fmr || '',
              pickingTicket: fila.pickingTicket || '',
              fotoCount: 0,
            })
          );
        } catch (err) {
          insercionFallo = err.message;
          break;
        }
      }
      if (insercionFallo) {
        resultados.push({ ok: false, fila, error: `Error al insertar: ${insercionFallo}` });
        continue;
      }

      if (pendiente > 0) {
        resultados.push({ ok: false, fila, error: `Stock migrado insuficiente: faltaron ${pendiente} de ${fila.cantidad}.`, cubierto: (Number(fila.cantidad) || 0) - pendiente });
      } else {
        resultados.push({ ok: true, fila });
      }
    }

    return NextResponse.json({ resultados });
  } catch (err) {
    return serverError(err, 'No se pudo procesar el lote de despachos.');
  }
}
