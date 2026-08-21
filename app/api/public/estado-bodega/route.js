import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { nowChile } from '@/lib/helpers';
import { ANCLA_TURNO_A, ANCLA_TURNO_B, estadoDeCuadrilla, turnoDeEvento } from '@/lib/turnoRotacion';

// endpoint público sin sesión (panel de login, ver noatum-spline-login.tsx).
// solo números agregados del día, nunca filas con patentes/guías/nombres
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
        // en el día de entrega, estadoDeCuadrilla marca "en terreno" para los
        // dos turnos a la vez. turnoDeEvento desempata según la hora.
        activo: turnoDeEvento(hoy, hora),
      },
      hoy: { recepciones, despachos, movimientos: recepciones + despachos },
    });
  } catch (err) {
    // no debe tumbar la pantalla de login, solo se queda sin overlay de datos
    console.error('[EstadoBodega] No se pudo calcular:', err.message);
    return NextResponse.json({ turno: null, hoy: null }, { status: 200 });
  }
}
