import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Datos marzo-agosto 2026, cargados una vez desde la exportación de WhatsApp
// de "Recepción Turno A/B" (supabase/migrations/2026_camiones_recepcion_historico.sql).
// Es fija, no se recalcula. Separada de GET() para que export/route.js la reuse.
export async function getCamiones(supabase) {
  const { data, error } = await supabase
    .from('camiones_recepcion_historico')
    .select('turno, fecha, patente, conductor, proveedor, guia, numero')
    .order('fecha', { ascending: true });

  // si la tabla no existe aún, lista vacía en vez de reventar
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
