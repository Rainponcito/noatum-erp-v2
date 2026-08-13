import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES } from '@/lib/permissions';

const TIPO_EVENTO_LABEL = {
  CREACION: 'Protocolo creado',
  EDICION_ENCABEZADO: 'Encabezado editado',
  EDICION_NUMERO: 'Número de protocolo editado',
  REAPERTURA: 'Protocolo reabierto',
  FINALIZACION: 'Protocolo finalizado',
  CALIBRACION_VENCIDA_AUTORIZADA: 'Cierre autorizado con calibración vencida',
};

// Log general de Preservación: junta en una sola línea de tiempo los
// eventos de auditoría de cada protocolo (protocolo_historial — antes se
// guardaban pero nunca se mostraban en ningún lado) con las preservaciones
// ya finalizadas (tabla preservaciones, que sí tiene el usuario que las
// hizo). Reemplaza la pestaña "Historial" que antes solo mostraba
// ejecuciones sueltas sin el resto de los movimientos del protocolo
// (creación, reapertura, edición de encabezado/número, autorización de
// calibración vencida).
export async function GET(req) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(Number(searchParams.get('limit')) || 200, 500);

    const [{ data: eventos, error: eventosErr }, { data: preservacionesRaw, error: presErr }] = await Promise.all([
      auth.supabase.from('protocolo_historial').select('*').order('created_at', { ascending: false }).limit(limit),
      auth.supabase.from('preservaciones').select('*').order('created_at', { ascending: false }).limit(limit),
    ]);
    if (eventosErr) throw new Error(eventosErr.message);
    if (presErr) throw new Error(presErr.message);

    const protocoloIds = [...new Set((eventos || []).map((e) => e.protocolo_id).filter(Boolean))];
    const { data: protocolos, error: protoErr } = protocoloIds.length
      ? await auth.supabase.from('protocolos_preservacion').select('id, numero_protocolo, item_id').in('id', protocoloIds)
      : { data: [] };
    if (protoErr) throw new Error(protoErr.message);
    const protocolosById = new Map((protocolos || []).map((p) => [p.id, p]));

    const itemIds = [...new Set([
      ...(protocolos || []).map((p) => p.item_id),
      ...(preservacionesRaw || []).map((p) => p.item_id),
    ].filter(Boolean))];
    const { data: itemsRows, error: itemsErr } = itemIds.length
      ? await auth.supabase.from('items').select('id, descripcion, tag, codigoNoatum').in('id', itemIds)
      : { data: [] };
    if (itemsErr) throw new Error(itemsErr.message);
    const itemsById = new Map((itemsRows || []).map((it) => [it.id, it]));

    const entradasEventos = (eventos || []).map((e) => {
      const proto = protocolosById.get(e.protocolo_id);
      const item = proto ? itemsById.get(proto.item_id) : null;
      return {
        id: `evento-${e.id}`,
        tipo: e.tipo_evento,
        tipoLabel: TIPO_EVENTO_LABEL[e.tipo_evento] || e.tipo_evento,
        fecha: e.fecha,
        hora: e.hora,
        usuario: e.usuario,
        motivo: e.motivo || null,
        numeroProtocolo: proto?.numero_protocolo || null,
        item: item ? { descripcion: item.descripcion, tag: item.tag, codigoNoatum: item.codigoNoatum } : null,
      };
    });

    const entradasPreservaciones = (preservacionesRaw || []).map((p) => {
      const item = itemsById.get(p.item_id);
      return {
        id: `preservacion-${p.id}`,
        tipo: 'FINALIZACION',
        tipoLabel: 'Protocolo finalizado',
        fecha: p.fecha,
        hora: null,
        usuario: p.usuario,
        motivo: p.observacion || null,
        numeroProtocolo: p.protocolos || null,
        item: item ? { descripcion: item.descripcion, tag: item.tag, codigoNoatum: item.codigoNoatum } : null,
      };
    });

    // Evita duplicar la finalización: ya aparece como evento FINALIZACION
    // (con hora exacta) en protocolo_historial cuando ese protocolo tiene
    // filas ahí — la entrada de `preservaciones` solo se agrega si no hay
    // ya un evento FINALIZACION para el mismo número de protocolo.
    const numerosConEventoFinal = new Set(
      entradasEventos.filter((e) => e.tipo === 'FINALIZACION').map((e) => e.numeroProtocolo)
    );
    const combinado = [
      ...entradasEventos,
      ...entradasPreservaciones.filter((p) => !numerosConEventoFinal.has(p.numeroProtocolo)),
    ].sort((a, b) => {
      const fa = `${a.fecha || ''}T${a.hora || '00:00:00'}`;
      const fb = `${b.fecha || ''}T${b.hora || '00:00:00'}`;
      return fb.localeCompare(fa);
    });

    return NextResponse.json(combinado.slice(0, limit));
  } catch (err) {
    return serverError(err);
  }
}
