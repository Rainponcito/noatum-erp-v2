import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Histórico mensual (marzo-agosto 2026) de recepciones/chequeos/despachos
// por turno, importado una sola vez desde una planilla que se llevaba en
// paralelo (ver supabase/migrations/2026_avance_turno_historico.sql) —
// referencia fija, nunca se recalcula sola a diferencia de
// /api/actividad/ranking (que sí lee movimientos en vivo). Mismo permiso
// que ese endpoint: quien puede ver el avance por turno puede ver este
// histórico también.
// Separado de GET() para que la exportación a Excel (ver
// ../ranking/export/route.js) arme el período "Desde marzo" con
// exactamente los mismos datos que ve la pantalla.
export async function getHistoricoMensual(supabase) {
  const { data, error } = await supabase
    .from('avance_turno_historico_mensual')
    .select('mes, turno, recepciones, cantidad_recibida, chequeos, cantidad_chequeada, despachos, cantidad_despachada')
    .order('mes', { ascending: true });

  // Tabla todavía no migrada: se responde con lista vacía en vez de un
  // error — la sección "Histórico mensual" simplemente no tiene nada
  // que mostrar todavía, no es una falla del resto de Avance por Turno.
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
