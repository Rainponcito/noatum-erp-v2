import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { isValidUbicacion } from '@/lib/warehouseZones';
import { getEffectiveZonesServer } from '@/lib/server/bodegaZonas';

// GET: historial de cambios de ubicación, más reciente primero. Filtros
// opcionales — ?itemId= para el timeline de un material puntual, ?zona=
// para "ver historial de esta zona" desde el mapa (coincide contra
// ubicacion_nueva U ubicacion_anterior, para no perder de vista los
// cambios que sacaron material de esa zona).
export async function GET(req) {
  const auth = await requireRole(MODULE_ACCESS['mapa-bodega']);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const itemId = searchParams.get('itemId');
    const zona = searchParams.get('zona');

    const data = await fetchAllRows(() => {
      let q = auth.supabase.from('cambios_ubicacion').select('*').order('created_at', { ascending: false });
      if (itemId) q = q.eq('item_id', itemId);
      if (zona) q = q.or(`ubicacion_nueva.eq.${zona},ubicacion_anterior.eq.${zona}`);
      return q;
    });
    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo obtener el historial de ubicaciones.');
  }
}

// POST: reubica uno o varios materiales a una zona nueva. Recorre cada
// id server-side (nunca un UPDATE masivo directo) — mismo criterio que
// el borrado masivo de materiales (app/api/items/route.js DELETE):
// resultado en 3 baldes (updated/omitted/errors), el éxito parcial es
// un resultado válido, no un error general.
export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS['mapa-bodega']);
  if (!auth.ok) return auth.response;
  try {
    const { ids, nuevaUbicacion, observaciones } = await req.json();
    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'Falta la lista de materiales a mover' }, { status: 400 });
    }
    const zona = String(nuevaUbicacion || '').trim().toUpperCase();
    const zonas = await getEffectiveZonesServer(auth.supabase);
    if (!zona || !isValidUbicacion(zona, zonas)) {
      return NextResponse.json({ error: 'La zona de destino no es válida' }, { status: 400 });
    }

    const usuario = auth.user.name || auth.user.username;
    const origen = ids.length > 1 ? 'masivo' : 'manual';
    const supabase = auth.supabase;

    const updated = [];
    const omitted = [];
    const errors = [];

    for (const id of ids) {
      const { data: item, error: itemErr } = await supabase
        .from('items')
        .select('id, "codigoNoatum", ubicacion')
        .eq('id', id)
        .maybeSingle();

      if (itemErr || !item) {
        errors.push({ id, reason: 'Material no encontrado' });
        continue;
      }

      const code = item.codigoNoatum || 'DESCONOCIDO';

      if ((item.ubicacion || '').trim().toUpperCase() === zona) {
        omitted.push({ id, code, reason: 'Ya está en esa ubicación' });
        continue;
      }

      const { error: updateErr } = await supabase
        .from('items')
        .update({ ubicacion: zona })
        .eq('id', id);

      if (updateErr) {
        errors.push({ id, code, reason: 'No se pudo actualizar por un error interno' });
        continue;
      }

      const { error: histErr } = await supabase.from('cambios_ubicacion').insert({
        item_id: id,
        item_codigo_noatum: code,
        ubicacion_anterior: item.ubicacion || null,
        ubicacion_nueva: zona,
        usuario,
        origen,
        observaciones: observaciones || null,
      });
      if (histErr) console.error(`[cambios-ubicacion] No se pudo registrar el historial del material ${code}:`, histErr.message);

      updated.push({ id, code, ubicacionAnterior: item.ubicacion || null });
    }

    return NextResponse.json({ updated, omitted, errors });
  } catch (err) {
    return serverError(err, 'No se pudo cambiar la ubicación.');
  }
}
