import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Camiones recepcionados marzo-agosto 2026, por turno — extraídos una
// sola vez de la exportación de WhatsApp de "Recepción Turno A/B" (ver
// supabase/migrations/2026_camiones_recepcion_historico.sql). Referencia
// fija, igual criterio que /api/actividad/historico-mensual: nunca se
// recalcula sola, no vive de movimientos en vivo. Mismo permiso que
// Avance por Turno: quien puede ver ese reporte ve este también.
//
// Separada de GET() (igual que computeRanking/getHistoricoMensual) para
// que app/api/actividad/camiones/export/route.js reuse exactamente los
// mismos datos sin repetir la consulta.
export async function getCamiones(supabase) {
  const { data, error } = await supabase
    .from('camiones_recepcion_historico')
    .select('turno, fecha, patente, conductor, proveedor, guia, numero')
    .order('fecha', { ascending: true });

  // Tabla todavía no migrada: lista vacía en vez de un error — la
  // sección simplemente no tiene nada que mostrar todavía.
  if (error) return [];

  return (data || []).map((r) => ({
    turno: r.turno,
    fecha: r.fecha,
    patente: r.patente || '',
    conductor: r.conductor || '',
    proveedor: r.proveedor || '',
    guia: r.guia || '',
    numero: r.numero || '',
  }));
}

export async function GET() {
  const auth = await requireRole(MODULE_ACCESS.ranking);
  if (!auth.ok) return auth.response;

  try {
    const camiones = await getCamiones(auth.supabase);
    return NextResponse.json({ camiones });
  } catch (err) {
    return serverError(err, 'No se pudieron obtener los camiones recepcionados.');
  }
}
