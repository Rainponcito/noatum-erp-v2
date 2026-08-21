import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';
import { ANCLA_TURNO_A, ANCLA_TURNO_B, estadoDeCuadrilla, turnoDeEvento } from '@/lib/turnoRotacion';

// Solo la pastilla del header ("Turno A · día 3 de 8"). Pura matemática
// de fechas, sin consultas a la base (a diferencia de /api/actividad/ranking).
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { fecha: hoy, hora } = nowChile();
    return NextResponse.json({
      A: estadoDeCuadrilla(hoy, ANCLA_TURNO_A),
      B: estadoDeCuadrilla(hoy, ANCLA_TURNO_B),
      // en los días de entrega compartida ambos turnos quedan "en terreno" a
      // la vez; turnoDeEvento desempata mirando la hora
      activo: turnoDeEvento(hoy, hora),
    });
  } catch (err) {
    return serverError(err, 'No se pudo calcular el turno actual.');
  }
}
