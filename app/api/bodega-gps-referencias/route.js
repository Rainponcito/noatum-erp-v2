import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// incluye puntos sin lat/lng todavía: el cliente los usa para saber si ya
// hay suficientes calibrados (ver lib/geo/affineTransform.js)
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

// solo Admin. Se pueden agregar más puntos que los 4 de la migración inicial,
// más puntos = mejor ajuste GPS→mapa. map_x/map_y los toca el admin en el plano,
// lat/lng se capturan parado en el punto real.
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

// "Volver a marcar" desde el Mapa de Bodega, parado en el punto real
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
