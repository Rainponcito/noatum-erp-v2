import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { nowChile } from '@/lib/helpers';
import { ANCLA_TURNO_A, ANCLA_TURNO_B, estadoDeCuadrilla, turnoDeEvento } from '@/lib/turnoRotacion';

// Único endpoint que se puede pedir SIN sesión (login/registro, panel
// izquierdo — ver noatum-spline-login.tsx). A propósito devuelve solo
// números agregados del día de hoy, nunca filas: nada de patentes,
// guías, proveedores ni nombres de usuario — cualquiera que vea la
// pantalla de login (sin haber iniciado sesión) puede ver esto.
export async function GET() {
  try {
    const { fecha: hoy, hora } = nowChile();

    const { data: movs, error } = await getSupabaseAdmin()
      .from('movimientos')
      .select('tipo')
      .eq('fecha', hoy);
    if (error) throw error;

    let recepciones = 0;
    let despachos = 0;
    for (const m of movs || []) {
      if (m.tipo === 'Entrada') recepciones += 1;
      else if (m.tipo === 'Salida') despachos += 1;
    }

    return NextResponse.json({
      turno: {
        A: estadoDeCuadrilla(hoy, ANCLA_TURNO_A),
        B: estadoDeCuadrilla(hoy, ANCLA_TURNO_B),
        // Los dos días de entrega (el día 8 de un lado = día 1 del otro)
        // los reporta estadoDeCuadrilla como "en terreno" para AMBOS
        // turnos a la vez — quién está realmente en la bodega ahora
        // mismo depende de la hora (turnoDeEvento, misma lógica que usa
        // el ranking para clasificar cada evento). Antes el panel vivo
        // asumía siempre Turno A en ese empate y se equivocaba cada vez
        // que ya había entregado el turno.
        activo: turnoDeEvento(hoy, hora),
      },
      hoy: { recepciones, despachos, movimientos: recepciones + despachos },
    });
  } catch (err) {
    // Nunca debe tumbar la pantalla de login: si algo falla acá, el
    // panel izquierdo simplemente se queda con la foto sin el overlay
    // de datos (ver EstadoBodegaPanel.tsx).
    console.error('[EstadoBodega] No se pudo calcular:', err.message);
    return NextResponse.json({ turno: null, hoy: null }, { status: 200 });
  }
}
