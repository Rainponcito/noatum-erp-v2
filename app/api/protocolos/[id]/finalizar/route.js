import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES, PROTOCOLO_FORZAR_CALIBRACION_ROLES } from '@/lib/permissions';

// Todo el finalizado pasa por una RPC atómica (finalizar_protocolo_preservacion, ver
// supabase/migrations/2026_sprint_maestro_protocolo_atomicidad.sql) para que si algo falla
// a mitad de camino Postgres revierta todo y no quede un protocolo FINALIZADO a medias.
export async function POST(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;

    // el body solo trae observación y el flag de forzar calibración; todo lo demás lo relee la RPC de la base
    let observacion = null;
    let forzarCalibracionVencida = false;
    try {
      const body = await req.json();
      if (body && typeof body.observacion === 'string') observacion = body.observacion;
      // el flag solo cuenta si el rol autenticado (requireRole, no el body) puede forzar
      if (body && body.forzarCalibracionVencida === true && PROTOCOLO_FORZAR_CALIBRACION_ROLES.includes(auth.user.role)) {
        forzarCalibracionVencida = true;
      }
    } catch {
      // body vacío, ok
    }

    const usuario = auth.user.name || auth.user.username;

    const { data, error } = await auth.supabase.rpc('finalizar_protocolo_preservacion', {
      p_protocolo_id: id,
      p_usuario: usuario,
      p_observacion: observacion,
      p_forzar_calibracion_vencida: forzarCalibracionVencida,
    });

    if (error) {
      const msg = error.message || '';
      if (msg.includes('NOT_FOUND')) {
        return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });
      }
      if (msg.includes('ALREADY_FINALIZED')) {
        return NextResponse.json({ error: 'Este protocolo ya está finalizado', code: 'ALREADY_FINALIZED' }, { status: 409 });
      }
      if (msg.includes('CALIBRACION_VENCIDA')) {
        return NextResponse.json({
          error: msg.replace(/^.*CALIBRACION_VENCIDA:\s*/, ''),
          code: 'CALIBRACION_VENCIDA',
          puedeForzar: PROTOCOLO_FORZAR_CALIBRACION_ROLES.includes(auth.user.role),
        }, { status: 409 });
      }
      if (msg.includes('VALIDATION_FAILED')) {
        return NextResponse.json({ error: msg.replace(/^.*VALIDATION_FAILED:\s*/, '') }, { status: 400 });
      }
      throw new Error(msg);
    }

    // aplanado porque ProtocoloDigitalModal espera { ...prev, ...finalizado }
    return NextResponse.json({
      ...data.protocolo,
      ejecucion_id: data.ejecucion_id,
      proxima_fecha: data.proxima_fecha,
      estado_check: data.estado_check,
    });
  } catch (err) {
    return serverError(err);
  }
}
