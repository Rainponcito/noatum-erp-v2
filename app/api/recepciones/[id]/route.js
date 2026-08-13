import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';

// Detalle de una recepción: cabecera + líneas + los ítems que generó
// cada línea (para la vista de trazabilidad "todo lo que llegó junto").
export async function GET(req, { params }) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const supabase = auth.supabase;

    const { data: recepcion, error: recErr } = await supabase
      .from('recepciones')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (recErr) throw new Error(recErr.message);
    if (!recepcion) return NextResponse.json({ error: 'Recepción no encontrada' }, { status: 404 });

    const { data: lineas, error: lineasErr } = await supabase
      .from('recepcion_lineas')
      .select('*')
      .eq('recepcion_id', id)
      .order('created_at', { ascending: true });
    if (lineasErr) throw new Error(lineasErr.message);

    const { data: items, error: itemsErr } = await supabase
      .from('items')
      .select('*')
      .eq('recepcionCodigo', recepcion.codigo)
      .order('unidadNum', { ascending: true });
    if (itemsErr) throw new Error(itemsErr.message);

    const lineasConItems = (lineas || []).map((linea) => ({
      ...linea,
      items: (items || []).filter((it) => it.linea_recepcion_id === linea.id),
    }));

    return NextResponse.json({ recepcion, lineas: lineasConItems });
  } catch (err) {
    return serverError(err, 'No se pudo obtener el detalle de la recepción.');
  }
}
