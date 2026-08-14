import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Migración masiva de bodega — fase Entrada: crea recepciones reales
// (mismo RPC crear_recepcion que usa el formulario normal, ver
// 2026_recepciones_crear_recepcion_consolidado.sql) a partir de grupos
// ya armados en el navegador (lib/excel/bodegaMigracion.js#agruparEntradasPorProtocolo).
// Procesa UN lote por request — miles de filas en una sola llamada se
// pasarían del timeout de una función serverless; el cliente manda
// varios lotes en secuencia (ver el panel de Migración en
// Administración) mostrando progreso entre uno y otro.
//
// Cada grupo trae un client_request_id determinístico: si la migración
// se corta a mitad de camino (se cierra la pestaña, se corta la
// conexión) y se vuelve a correr con el mismo archivo, crear_recepcion
// reconoce los grupos ya creados por ese id y los devuelve tal cual en
// vez de duplicarlos — retomar después de una interrupción es seguro.
export async function POST(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;

  try {
    const { grupos } = await req.json();
    if (!Array.isArray(grupos) || !grupos.length) {
      return NextResponse.json({ error: 'No se recibieron grupos para procesar' }, { status: 400 });
    }

    const resultados = [];
    for (const grupo of grupos) {
      const payload = {
        fecha: grupo.fecha,
        guia: grupo.guia,
        ordenCompra: grupo.ordenCompra || '',
        proveedor: grupo.proveedor,
        observaciones: grupo.observaciones || '',
        client_request_id: grupo.clientRequestId,
        lineas: grupo.lineas,
      };
      const { data, error } = await auth.supabase.rpc('crear_recepcion', {
        p_payload: payload,
        p_usuario: grupo.recibidoPor,
      });
      if (error) {
        resultados.push({ clientRequestId: grupo.clientRequestId, ok: false, error: error.message });
      } else {
        resultados.push({
          clientRequestId: grupo.clientRequestId,
          ok: true,
          codigo: data?.recepcion?.codigo || null,
          idempotent: data?.idempotent || false,
        });
      }
    }

    return NextResponse.json({ resultados });
  } catch (err) {
    return serverError(err, 'No se pudo procesar el lote de recepciones.');
  }
}
