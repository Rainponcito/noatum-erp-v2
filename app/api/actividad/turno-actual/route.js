import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';
import { ANCLA_TURNO_A, ANCLA_TURNO_B, estadoDeCuadrilla } from '@/lib/turnoRotacion';

// Estado actual de la rotación 8x6, sin nada de actividad — solo la
// pastilla del header ("Turno A · día 3 de 8"), que se pide en cada
// carga de página. A diferencia de /api/actividad/ranking (que sí
// necesita leer movimientos/despachos/protocolos/etc.), esto es pura
// matemática de fechas, cero consultas a la base de datos.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const hoy = nowChile().fecha;
    return NextResponse.json({
      A: estadoDeCuadrilla(hoy, ANCLA_TURNO_A),
      B: estadoDeCuadrilla(hoy, ANCLA_TURNO_B),
    });
  } catch (err) {
    return serverError(err, 'No se pudo calcular el turno actual.');
  }
}
