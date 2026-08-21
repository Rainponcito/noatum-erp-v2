import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// el cliente usa esto para resolver en qué patio cae una lectura GPS
// (lib/geo/affineTransform.js, resolveZoneFromGpsPolygons)
export async function GET() {
  const auth = await requireRole(MODULE_ACCESS['mapa-bodega']);
  if (!auth.ok) return auth.response;
  try {
    const { data, error } = await auth.supabase
      .from('bodega_zona_poligonos')
      .select('*')
      .order('zone_key', { ascending: true });
    if (error) throw new Error(error.message);
    return NextResponse.json(data || []);
  } catch (err) {
    return serverError(err, 'No se pudieron obtener los polígonos trazados del mapa.');
  }
}

// reemplaza el trazado anterior del mismo patio, no acumula versiones
export async function POST(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { zoneKey, puntos } = await req.json();
    if (!zoneKey || !Array.isArray(puntos) || puntos.length < 3) {
      return NextResponse.json({ error: 'Se necesitan al menos 3 puntos caminados para trazar un patio' }, { status: 400 });
    }
    const puntosValidos = puntos.every((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (!puntosValidos) {
      return NextResponse.json({ error: 'Los puntos caminados tienen datos inválidos' }, { status: 400 });
    }

    const usuario = auth.user.name || auth.user.username;
    const { data, error } = await auth.supabase
      .from('bodega_zona_poligonos')
      .upsert(
        {
          zone_key: zoneKey,
          puntos,
          capturado_por: usuario,
          capturado_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'zone_key' }
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo guardar el patio trazado.');
  }
}

export async function DELETE(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const zoneKey = searchParams.get('zoneKey');
    if (!zoneKey) return NextResponse.json({ error: 'Falta el patio a borrar' }, { status: 400 });

    const { error } = await auth.supabase.from('bodega_zona_poligonos').delete().eq('zone_key', zoneKey);
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo borrar el patio trazado.');
  }
}
