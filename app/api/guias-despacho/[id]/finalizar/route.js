import { NextResponse, after } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, hasAdminAccess } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { sendPushNotification } from '@/lib/push/webpush';

// solo quien tomó la guía (o Admin), y solo si está EN_PROCESO
export async function POST(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { data: guia, error: fetchErr } = await auth.supabase
      .from('guias_despacho')
      .select('estado, tomada_por, numero_guia, camion')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr) throw new Error(fetchErr.message);
    if (!guia) return NextResponse.json({ error: 'Guía no encontrada' }, { status: 404 });

    const usuario = auth.user.name || auth.user.username;
    if (guia.estado !== 'EN_PROCESO') {
      return NextResponse.json({ error: 'Esta guía todavía no fue tomada, o ya se finalizó.' }, { status: 409 });
    }
    if (!hasAdminAccess(auth.user.role) && guia.tomada_por !== usuario) {
      return NextResponse.json({ error: 'Solo quien tomó esta guía puede finalizar el chequeo.' }, { status: 403 });
    }
    if (!guia.numero_guia || !guia.camion) {
      return NextResponse.json({ error: 'Completá al menos el N° de guía y el camión antes de finalizar el chequeo.' }, { status: 400 });
    }

    const { data, error } = await auth.supabase
      .from('guias_despacho')
      .update({ estado: 'FINALIZADO', finalizada_por: usuario, finalizada_en: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    const mensaje = `✅ ${usuario} finalizó el chequeo — Guía N° ${data.numero_guia} · Camión ${data.camion}.`;
    // sin after() la función serverless se puede congelar antes de que termine el push (ver guias-despacho/route.js)
    after(() => {
      sendPushNotification(mensaje, { title: 'Chequeo finalizado', url: '/' })
        .catch((err) => console.error('[guias-despacho/finalizar] Error notificando por push:', err.message));
    });

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo finalizar el chequeo.');
  }
}
