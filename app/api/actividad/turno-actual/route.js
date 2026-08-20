import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';
import { ANCLA_TURNO_A, ANCLA_TURNO_B, estadoDeCuadrilla, turnoDeEvento } from '@/lib/turnoRotacion';

// Estado actual de la rotación 8x6, sin nada de actividad — solo la
// pastilla del header ("Turno A · día 3 de 8"), que se pide en cada
// carga de página. A diferencia de /api/actividad/ranking (que sí
// necesita leer movimientos/despachos/protocolos/etc.), esto es pura
// matemática de fechas, cero consultas a la base de datos.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { fecha: hoy, hora } = nowChile();
    return NextResponse.json({
      A: estadoDeCuadrilla(hoy, ANCLA_TURNO_A),
      B: estadoDeCuadrilla(hoy, ANCLA_TURNO_B),
      // En los 2 días de entrega compartida (día 8 de un turno = día 1
      // del otro) estadoDeCuadrilla marca a AMBOS como "en terreno" a la
      // vez — la pastilla del header necesita elegir UNO solo para
      // mostrar, y antes de esto siempre mostraba "A" en ese empate sin
      // mirar la hora, aunque ya hubiera entregado el turno.
      activo: turnoDeEvento(hoy, hora),
    });
  } catch (err) {
    return serverError(err, 'No se pudo calcular el turno actual.');
  }
}
