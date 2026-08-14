import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

function norm(v) {
  return String(v ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
}

// Backfill de comentarios ("Comentarios de Recepción") para recepciones
// que la migración de bodega YA creó antes de que este campo viajara
// por línea (ver lib/excel/bodegaMigracion.js) — sin esto, esos
// comentarios quedaban perdidos para siempre en las recepciones ya
// existentes, porque crear_recepcion es idempotente por
// client_request_id y un re-run normal de la migración no las vuelve a
// tocar.
//
// No hay ninguna columna que diga "esta fila de recepcion_lineas vino
// de tal fila del Excel" — el match es por CONTENIDO (descripción +
// Item Code + cantidad + unidad + ubicación, todo normalizado como lo
// deja crear_recepcion en mayúsculas) dentro de la misma recepción,
// consumiendo cada fila de la base una sola vez — así dos líneas
// idénticas dentro del mismo protocolo no se pisan entre sí.
export async function POST(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;

  try {
    const { grupos } = await req.json();
    if (!Array.isArray(grupos) || !grupos.length) {
      return NextResponse.json({ error: 'No se recibieron grupos para procesar' }, { status: 400 });
    }

    const clientRequestIds = grupos.map((g) => g.clientRequestId).filter(Boolean);
    const { data: recepciones, error: recErr } = await auth.supabase
      .from('recepciones')
      .select('id, client_request_id')
      .in('client_request_id', clientRequestIds);
    if (recErr) throw new Error(recErr.message);
    const recepcionPorClientId = new Map((recepciones || []).map((r) => [r.client_request_id, r.id]));

    const recepcionIds = [...recepcionPorClientId.values()];
    const { data: todasLasLineas, error: lineasErr } = await auth.supabase
      .from('recepcion_lineas')
      .select('id, recepcion_id, descripcion, "itemCode", cantidad, unidad, ubicacion, observaciones')
      .in('recepcion_id', recepcionIds.length ? recepcionIds : ['00000000-0000-0000-0000-000000000000']);
    if (lineasErr) throw new Error(lineasErr.message);

    const lineasPorRecepcion = new Map();
    for (const l of todasLasLineas || []) {
      if (!lineasPorRecepcion.has(l.recepcion_id)) lineasPorRecepcion.set(l.recepcion_id, []);
      lineasPorRecepcion.get(l.recepcion_id).push(l);
    }

    const resultados = [];
    for (const grupo of grupos) {
      const recepcionId = recepcionPorClientId.get(grupo.clientRequestId);
      if (!recepcionId) {
        resultados.push({ clientRequestId: grupo.clientRequestId, ok: false, motivo: 'Esa recepción todavía no existe (se creará con el comentario incluido cuando se migre).' });
        continue;
      }
      const disponibles = lineasPorRecepcion.get(recepcionId) || [];
      let actualizadas = 0;
      let sinComentario = 0;
      let sinMatch = 0;
      for (const linea of grupo.lineas) {
        if (!linea.observaciones) { sinComentario++; continue; }
        const idx = disponibles.findIndex((db) =>
          norm(db.descripcion) === norm(linea.descripcion) &&
          norm(db.itemCode) === norm(linea.itemCode) &&
          Number(db.cantidad) === Number(linea.cantidad) &&
          norm(db.unidad) === norm(linea.unidad) &&
          norm(db.ubicacion) === norm(linea.ubicacion)
        );
        if (idx === -1) { sinMatch++; continue; }
        const [dbLinea] = disponibles.splice(idx, 1);
        if (norm(dbLinea.observaciones) === norm(linea.observaciones)) continue; // ya lo tenía (re-run)
        const { error: updErr } = await auth.supabase
          .from('recepcion_lineas')
          .update({ observaciones: linea.observaciones })
          .eq('id', dbLinea.id);
        if (updErr) { resultados.push({ clientRequestId: grupo.clientRequestId, ok: false, motivo: updErr.message }); continue; }
        actualizadas++;
      }
      resultados.push({ clientRequestId: grupo.clientRequestId, ok: true, actualizadas, sinComentario, sinMatch });
    }

    return NextResponse.json({ resultados });
  } catch (err) {
    return serverError(err, 'No se pudo actualizar los comentarios.');
  }
}
