import { NextResponse, after } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { sendPushNotification } from '@/lib/push/webpush';

// Toma una guía pendiente para chequearla — condición atómica
// (.eq('estado', 'PENDIENTE') en el propio UPDATE, no un SELECT previo
// + UPDATE separado) para que dos personas no puedan "tomar" la misma
// guía en una carrera: si ya no está PENDIENTE cuando llega este UPDATE,
// no actualiza ninguna fila y se informa que ya fue tomada.
export async function POST(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const usuario = auth.user.name || auth.user.username;

    const { data, error } = await auth.supabase
      .from('guias_despacho')
      .update({ estado: 'EN_PROCESO', tomada_por: usuario, tomada_en: new Date().toISOString() })
      .eq('id', id)
      .eq('estado', 'PENDIENTE')
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);

    if (!data) {
      const { data: actual } = await auth.supabase.from('guias_despacho').select('estado, tomada_por').eq('id', id).maybeSingle();
      if (!actual) return NextResponse.json({ error: 'Guía no encontrada' }, { status: 404 });
      return NextResponse.json(
        { error: `Esta guía ya fue tomada por ${actual.tomada_por || 'otra persona'}.`, code: 'ALREADY_TAKEN' },
        { status: 409 }
      );
    }

    // Igual que en la subida: nada de código interno (GD-######), no
    // significa nada en bodega. Como todavía no hay N° de guía real (se
    // completa recién ahora que se toma), se identifica por quién la
    // subió — dato que la persona ya vio en el aviso de "guía nueva" y
    // que le permite reconocer cuál es sin repetir esa misma oración.
    const mensaje = usuario === data.subido_por
      ? `🔧 ${usuario} tomó para chequear la guía que subió.`
      : `🔧 ${usuario} tomó para chequear la guía subida por ${data.subido_por}.`;
    // after(): sin esto, la función serverless se puede congelar apenas
    // se manda la respuesta, cortando el await pendiente dentro de
    // sendPushNotification antes de que termine (ver
    // app/api/guias-despacho/route.js).
    after(() => {
      sendPushNotification(mensaje, { title: 'Guía tomada para chequeo', url: '/' })
        .catch((err) => console.error('[guias-despacho/tomar] Error notificando por push:', err.message));
    });

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo tomar la guía.');
  }
}
