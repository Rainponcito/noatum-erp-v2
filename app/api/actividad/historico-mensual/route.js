import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Histórico marzo-agosto 2026, importado una vez desde una planilla externa
// (supabase/migrations/2026_avance_turno_historico.sql). No se recalcula,
// a diferencia de /api/actividad/ranking que sí lee en vivo.
// Separado de GET() para que ../ranking/export/route.js use los mismos datos.
export async function getHistoricoMensual(supabase) {
  const { data, error } = await supabase
    .from('avance_turno_historico_mensual')
    .select('mes, turno, recepciones, cantidad_recibida, chequeos, cantidad_chequeada, despachos, cantidad_despachada')
    .order('mes', { ascending: true });

  // sin migrar todavía -> vacío, no error
  if (error) return [];

  const porMes = new Map();
  for (const row of data || []) {
    if (!porMes.has(row.mes)) porMes.set(row.mes, { mes: row.mes });
    porMes.get(row.mes)[row.turno] = {
      recepciones: row.recepciones,
      cantidadRecibida: Number(row.cantidad_recibida),
      chequeos: row.chequeos,
      cantidadChequeada: Number(row.cantidad_chequeada),
      despachos: row.despachos,
      cantidadDespachada: Number(row.cantidad_despachada),
    };
  }
  return Array.from(porMes.values());
}

export async function GET() {
  const auth = await requireRole(MODULE_ACCESS.ranking);
  if (!auth.ok) return auth.response;

  try {
    const meses = await getHistoricoMensual(auth.supabase);
    return NextResponse.json({ meses });
  } catch (err) {
    return serverError(err, 'No se pudo cargar el histórico mensual.');
  }
}
