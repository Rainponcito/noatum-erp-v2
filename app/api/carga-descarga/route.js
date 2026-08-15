import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';

const TIPOS_VALIDOS = ['carga', 'descarga'];

// GET: cuántas cargas/descargas registró HOY quien pregunta — el
// contador chico que se ve arriba de los dos botones, para que la
// persona sepa que quedó registrado sin tener que ir a buscarlo a otro
// lado.
export async function GET() {
  const auth = await requireRole(MODULE_ACCESS['carga-descarga']);
  if (!auth.ok) return auth.response;
  try {
    const hoy = nowChile().fecha;
    const desdeUTC = new Date(Date.now() - 2 * 86400000).toISOString(); // margen generoso, se filtra exacto abajo
    const { data, error } = await auth.supabase
      .from('cargas_descargas_camion')
      .select('tipo, created_at')
      .eq('usuario', auth.user.username)
      .gte('created_at', desdeUTC);
    if (error) throw error;

    const hoyRows = (data || []).filter((r) => nowChile(new Date(r.created_at)).fecha === hoy);
    const carga = hoyRows.filter((r) => r.tipo === 'carga').length;
    const descarga = hoyRows.filter((r) => r.tipo === 'descarga').length;
    // Lista real de lo registrado hoy (no solo el conteo) — "Actividad de
    // esta sesión" en el cliente vivía SOLO en memoria del navegador y se
    // perdía al recargar la página o abrir la app de nuevo. Con esto
    // muestra lo que de verdad quedó guardado, más recientes primero.
    const registros = hoyRows
      .map((r) => ({ tipo: r.tipo, hora: nowChile(new Date(r.created_at)).hora.slice(0, 5) }))
      .sort((a, b) => b.hora.localeCompare(a.hora));
    return NextResponse.json({ fecha: hoy, carga, descarga, registros });
  } catch (err) {
    return serverError(err, 'No se pudo obtener el resumen de carga/descarga de hoy.');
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
