import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';

const TIPOS_VALIDOS = ['carga', 'descarga'];
// ventana móvil de 12h en vez de fecha de calendario, para que calce con el
// turno real (07:00-19:00, ver lib/turnoRotacion.js). Solo filtra lo que se
// muestra, no borra nada de la tabla
const VENTANA_TURNO_MS = 12 * 60 * 60 * 1000;

// contador de cargas/descargas del turno actual, para el resumen arriba de los botones
export async function GET() {
  const auth = await requireRole(MODULE_ACCESS['carga-descarga']);
  if (!auth.ok) return auth.response;
  try {
    const desdeUTC = new Date(Date.now() - VENTANA_TURNO_MS).toISOString();
    const { data, error } = await auth.supabase
      .from('cargas_descargas_camion')
      .select('tipo, created_at')
      .eq('usuario', auth.user.username)
      .gte('created_at', desdeUTC);
    if (error) throw error;

    const rows = data || [];
    const carga = rows.filter((r) => r.tipo === 'carga').length;
    const descarga = rows.filter((r) => r.tipo === 'descarga').length;
    // lista real de lo registrado, no solo el conteo — se pierde si solo queda en memoria del cliente
    const registros = rows
      .map((r) => ({ tipo: r.tipo, hora: nowChile(new Date(r.created_at)).hora.slice(0, 5) }))
      .sort((a, b) => b.hora.localeCompare(a.hora));
    return NextResponse.json({ fecha: nowChile().fecha, carga, descarga, registros });
  } catch (err) {
    return serverError(err, 'No se pudo obtener el resumen de carga/descarga del turno.');
  }
}

// evento suelto, sin ligar a ningún despacho/recepción/guía puntual
export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS['carga-descarga']);
  if (!auth.ok) return auth.response;
  try {
    const { tipo } = await req.json();
    if (!TIPOS_VALIDOS.includes(tipo)) {
      return NextResponse.json({ error: 'Tipo inválido: debe ser "carga" o "descarga"' }, { status: 400 });
    }

    const { data, error } = await auth.supabase
      .from('cargas_descargas_camion')
      .insert({ usuario: auth.user.username, tipo })
      .select('*')
      .single();
    if (error) throw error;

    return NextResponse.json({ success: true, registro: data });
  } catch (err) {
    return serverError(err, 'No se pudo registrar la carga/descarga.');
  }
}
