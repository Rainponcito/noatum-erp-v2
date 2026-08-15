import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';

const TIPOS_VALIDOS = ['carga', 'descarga'];
// La jornada real de bodega es de 12 horas (07:00-19:00, ver
// lib/turnoRotacion.js) — "hoy" por fecha de calendario no calza con
// eso: alguien que entra a las 6am ve entremezclado lo de ayer a la
// noche, y a la 1am ya "es mañana" aunque el turno siga siendo el mismo.
// Se usa una ventana móvil de 12h en vez de la fecha del calendario, así
// el operador ve justo lo de SU turno actual para corroborar cuánto
// llevaba hecho, ni más ni menos. Esto solo filtra lo que se MUESTRA acá
// — las filas nunca se borran de la base, siguen enteras para Avance por
// Turno y cualquier reporte.
const VENTANA_TURNO_MS = 12 * 60 * 60 * 1000;

// GET: cuántas cargas/descargas registró quien pregunta en las últimas
// 12 horas — el contador chico que se ve arriba de los dos botones, para
// que la persona sepa que quedó registrado sin tener que ir a buscarlo a
// otro lado.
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
    // Lista real de lo registrado en este turno (no solo el conteo) —
    // "Actividad de esta sesión" en el cliente vivía SOLO en memoria del
    // navegador y se perdía al recargar la página o abrir la app de
    // nuevo. Con esto muestra lo que de verdad quedó guardado, más
    // recientes primero.
    const registros = rows
      .map((r) => ({ tipo: r.tipo, hora: nowChile(new Date(r.created_at)).hora.slice(0, 5) }))
      .sort((a, b) => b.hora.localeCompare(a.hora));
    return NextResponse.json({ fecha: nowChile().fecha, carga, descarga, registros });
  } catch (err) {
    return serverError(err, 'No se pudo obtener el resumen de carga/descarga del turno.');
  }
}

// POST: registra un evento suelto de carga o descarga de camión — sin
// ligarlo a ningún despacho/recepción/guía puntual, es solo "hice una
// carga/descarga ahora" para operadores de grúa horquilla/telescópica.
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
