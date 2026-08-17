import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ONLY_SOPORTE } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { invalidarCacheMantenimiento } from '@/lib/server/mantenimiento';

// Prender/apagar el modo mantenimiento — exclusivo Soporte, mismo criterio
// de "llave maestra" que layout-config: es un cambio que afecta a todo el
// equipo de una. El estado en sí lo lee todo el mundo desde
// /api/status/mantenimiento (público).
export async function GET() {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;
  try {
    const { data, error } = await auth.supabase
      .from('mantenimiento_config')
      .select('activo, mensaje, actualizado_por, actualizado_at')
      .eq('id', 'global')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return NextResponse.json(data || { activo: false, mensaje: null, actualizado_por: null, actualizado_at: null });
  } catch (err) {
    return serverError(err, 'No se pudo obtener el estado de mantenimiento.');
  }
}

export async function PUT(req) {
  const auth = await requireRole(ONLY_SOPORTE);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const activo = body?.activo === true;
    const mensaje = typeof body?.mensaje === 'string' ? body.mensaje.trim().slice(0, 500) || null : null;

    const { error } = await auth.supabase.from('mantenimiento_config').upsert({
      id: 'global',
      activo,
      mensaje,
      actualizado_por: auth.user.username,
      actualizado_at: new Date().toISOString(),
    }, { onConflict: 'id' });
    if (error) throw new Error(error.message);

    invalidarCacheMantenimiento();
    return NextResponse.json({ success: true, activo, mensaje });
  } catch (err) {
    return serverError(err, 'No se pudo cambiar el modo mantenimiento.');
  }
}
