import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES, PROTOCOLO_FORZAR_CALIBRACION_ROLES } from '@/lib/permissions';

// Finaliza un protocolo mediante una única función RPC atómica en
// PostgreSQL (public.finalizar_protocolo_preservacion — ver
// supabase/migrations/2026_sprint_maestro_protocolo_atomicidad.sql).
// Ya no se hacen múltiples inserts/updates independientes desde acá: si
// cualquier paso de la RPC falla, Postgres revierte todo lo hecho en esa
// misma llamada — nunca queda un protocolo en FINALIZADO sin su
// ejecución/preservación/programa/historial correspondientes.
export async function POST(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;

    // Datos opcionales del cliente: una observación de cierre y, si el
    // rol lo permite, la autorización explícita para finalizar con algún
    // instrumento con calibración vencida. Todo lo demás que decide el
    // resultado (instrumentos, actividades, evidencias, ítem, frecuencia)
    // lo relee la función directamente de la base — nunca se confía en
    // el body para eso.
    let observacion = null;
    let forzarCalibracionVencida = false;
    try {
      const body = await req.json();
      if (body && typeof body.observacion === 'string') observacion = body.observacion;
      // Nunca se confía en el flag del cliente por sí solo: solo se
      // traduce a `true` si el rol autenticado (verificado por
      // requireRole arriba, no el body) está autorizado a forzar el
      // cierre con calibración vencida.
      if (body && body.forzarCalibracionVencida === true && PROTOCOLO_FORZAR_CALIBRACION_ROLES.includes(auth.user.role)) {
        forzarCalibracionVencida = true;
      }
    } catch {
      // body vacío (el frontend no manda nada hoy) — válido.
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

    // Se aplana la respuesta para mantener el mismo contrato plano que
    // ya consume ProtocoloDigitalModal (`{ ...prev, ...finalizado }`).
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
