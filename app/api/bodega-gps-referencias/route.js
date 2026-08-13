import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// GET: cualquier rol con acceso al Mapa de Bodega puede leer los puntos
// de referencia (incluye los que todavía no tienen lat/lng — el cliente
// los usa para saber si ya hay suficientes puntos calibrados para armar
// la transformación GPS→mapa, ver lib/geo/affineTransform.js).
export async function GET() {
  const auth = await requireRole(MODULE_ACCESS['mapa-bodega']);
  if (!auth.ok) return auth.response;
  try {
    const { data, error } = await auth.supabase
      .from('bodega_gps_referencias')
      .select('*')
      .order('label', { ascending: true });
    if (error) throw new Error(error.message);
    return NextResponse.json(data || []);
  } catch (err) {
    return serverError(err, 'No se pudieron obtener los puntos de referencia GPS.');
  }
}

// POST: solo Admin agrega un punto de referencia nuevo — la bodega real
// no es un rectángulo perfecto, así que además de los 4 sembrados por la
// migración se puede agregar cualquier cantidad de puntos extra en los
// quiebres/esquinas reales del predio (más puntos bien repartidos =
// mejor ajuste de la transformación GPS→mapa, ver
// lib/geo/affineTransform.js). `map_x`/`map_y` los elige el admin
// tocando el plano; `lat`/`lng` se capturan de una sola vez, parado
// físicamente en ese mismo punto.
export async function POST(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { label, map_x, map_y, lat, lng, accuracy } = await req.json();
    if (!label || !Number.isFinite(map_x) || !Number.isFinite(map_y) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: 'Faltan datos del punto de referencia' }, { status: 400 });
    }

    const usuario = auth.user.name || auth.user.username;
    const { data, error } = await auth.supabase
      .from('bodega_gps_referencias')
      .insert({
        label,
        map_x,
        map_y,
        lat,
        lng,
        accuracy_m: Number.isFinite(accuracy) ? accuracy : null,
        captured_by: usuario,
        captured_at: new Date().toISOString(),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo agregar el punto de referencia.');
  }
}

// DELETE: solo Admin — para sacar un punto agregado por error o que
// quedó con mala precisión y conviene reemplazar por otro en vez de
// volver a marcarlo en el mismo lugar.
export async function DELETE(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Falta el id del punto de referencia' }, { status: 400 });

    const { error } = await auth.supabase.from('bodega_gps_referencias').delete().eq('id', id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el punto de referencia.');
  }
}

// PUT: solo Admin puede recalibrar un punto ya existente — "Volver a
// marcar" desde el Mapa de Bodega, parado físicamente en el punto real.
export async function PUT(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { id, lat, lng, accuracy } = await req.json();
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: 'Faltan datos de la posición capturada' }, { status: 400 });
    }

    const usuario = auth.user.name || auth.user.username;
    const { data, error } = await auth.supabase
      .from('bodega_gps_referencias')
      .update({
        lat,
        lng,
        accuracy_m: Number.isFinite(accuracy) ? accuracy : null,
        captured_by: usuario,
        captured_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: 'Punto de referencia no encontrado' }, { status: 404 });

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo guardar la calibración.');
  }
}
