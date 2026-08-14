import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { crearConCodigo } from '@/lib/server/nextCode';

function normalizarCodigo(v) {
  return String(v || '').trim().toUpperCase().replace(/\s+/g, '');
}

// Marca cada movimiento creado por esta migración con un identificador
// estable de la fila de origen — es lo único que permite, en una
// próxima corrida (ej. después de agregar los ítems placeholder o los
// comentarios), reconocer "esta fila específica ya quedó migrada" y no
// volver a crearla. filaId lo arma bodegaMigracion.js#parseBodegaLegadaXlsx
// (determinístico: mismo archivo -> mismos filaId, siempre).
function tagMigracion(filaId) {
  return `[MIG:${filaId}]`;
}
const TAG_REGEX = /\[MIG:(S-\d+)\]/;

// Migración masiva de bodega — fase Salida: crea despachos reales
// (inserta en `movimientos`) a partir de filas ya parseadas. A
// diferencia de Entrada, acá no hay un RPC existente que sirva tal
// cual: cada fila del Excel legado solo trae el Item Code, no a qué
// lote/ítem específico pertenece — cada línea migrada en la fase
// Entrada es su propio material (itemCode nunca fue clave única, ver
// supabase/schema.sql), así que hay que decidir de cuál se descuenta.
// Se usa FIFO: el lote migrado más antiguo con stock disponible
// primero.
//
// SIEMPRE se crea el despacho, aunque dejе el material en stock
// negativo (no se salta ninguna fila por "no calza") — se prefiere que
// el descuadre quede visible como un número negativo real en Materiales
// antes que perder el registro de que ese despacho pasó. Si el Item
// Code no tiene NINGÚN lote migrado (nunca apareció en Entrada), se
// crea un ítem placeholder de una sola vez para poder engancharle el
// despacho.
//
// Reintentable: cada movimiento creado queda marcado con
// tagMigracion(fila.filaId) en su detalle — antes de procesar una fila
// se chequea si ya existe un movimiento con esa marca y, si la
// encuentra, se salta (no se duplica). Esto es lo que hace seguro
// volver a correr esta fase completa después de un cambio, sin
// duplicar lo que ya se había migrado bien.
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
    // lote. El mismo query de movimientos sirve para calcular stock Y
    // para detectar qué filas ya se migraron antes (trae `detalle`).
    const { data: items, error: itemsErr } = await auth.supabase
      .from('items')
      .select('id, "itemCode"');
    if (itemsErr) throw new Error(itemsErr.message);

    const { data: movs, error: movsErr } = await auth.supabase
      .from('movimientos')
      .select('"itemId", tipo, cantidad, fecha, detalle');
    if (movsErr) throw new Error(movsErr.message);

    const yaMigradas = new Set();
    for (const m of movs) {
      const match = m.detalle && m.detalle.match(TAG_REGEX);
      if (match) yaMigradas.add(match[1]);
    }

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
      if (!lotesPorCodigo.has(codigo)) lotesPorCodigo.set(codigo, []);
      lotesPorCodigo.get(codigo).push({ itemId: it.id, fecha: fechaEntradaPorItem.get(it.id) || '', restante: stockPorItem.get(it.id) || 0 });
    }
    for (const lotes of lotesPorCodigo.values()) lotes.sort((a, b) => a.fecha.localeCompare(b.fecha));

    async function crearItemPlaceholder(fila) {
      const { data: nuevoItem } = await crearConCodigo(auth.supabase, 'siguiente_codigo_noatum', (candidato) =>
        auth.supabase.from('items').insert({
          codigoNoatum: candidato,
          descripcion: fila.descripcion || `Material sin descripción (Item Code ${fila.itemCode || 'sin código'})`,
          proveedor: 'MIGRACIÓN',
          itemCode: fila.itemCode || '',
          unidad: fila.unidad || 'UN',
          ubicacion: fila.ubicacion || 'SIN UBICAR',
          custodia: 'BODEGA (MIGRADO)',
          estado: 'Activo',
          observaciones: 'Creado automáticamente por la migración de bodega: este Item Code no tiene ninguna entrada registrada en el Excel original.',
        }).select('id').single()
      );
      return nuevoItem;
    }

    const resultados = [];
    for (const fila of filas) {
      if (yaMigradas.has(fila.filaId)) {
        resultados.push({ ok: true, fila, yaMigrada: true });
        continue;
      }

      const codigo = normalizarCodigo(fila.itemCode);
      let pendiente = Number(fila.cantidad) || 0;
      const lotes = codigo ? (lotesPorCodigo.get(codigo) || []) : [];
      const asignaciones = [];
      for (const lote of lotes) {
        if (pendiente <= 0) break;
        if (lote.restante <= 0) continue;
        const usar = Math.min(lote.restante, pendiente);
        lote.restante -= usar;
        pendiente -= usar;
        asignaciones.push({ itemId: lote.itemId, cantidad: usar });
      }

      // Queda pendiente después de agotar los lotes disponibles (o no
      // había ninguno): el resto se asigna igual, al último lote usado
      // si hubo alguno (queda en negativo), o a un ítem placeholder
      // nuevo si el Item Code nunca apareció en Entrada.
      if (pendiente > 0) {
        if (asignaciones.length) {
          asignaciones[asignaciones.length - 1].cantidad += pendiente;
        } else {
          try {
            const nuevoItem = await crearItemPlaceholder(fila);
            asignaciones.push({ itemId: nuevoItem.id, cantidad: pendiente });
            if (codigo) lotesPorCodigo.set(codigo, [{ itemId: nuevoItem.id, fecha: fila.fecha, restante: -pendiente }]);
          } catch (err) {
            resultados.push({ ok: false, fila, error: `No se pudo crear el ítem placeholder: ${err.message}` });
            continue;
          }
        }
        pendiente = 0;
      }

      const detalle = `Despacho (migración) · PT ${fila.pickingTicket || '—'} · FMR ${fila.fmr || '—'}${fila.observaciones ? ` · ${fila.observaciones}` : ''} ${tagMigracion(fila.filaId)}`;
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

      yaMigradas.add(fila.filaId);
      resultados.push({ ok: true, fila });
    }

    return NextResponse.json({ resultados });
  } catch (err) {
    return serverError(err, 'No se pudo procesar el lote de despachos.');
  }
}
