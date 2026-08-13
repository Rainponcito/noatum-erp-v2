import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';

// Guarda/actualiza la suscripción push del navegador de la sesión
// actual. Cualquier rol autenticado puede activar los avisos — no está
// atado a un módulo puntual, así que no se restringe por MODULE_ACCESS.
export async function POST(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { subscription } = await req.json();
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return NextResponse.json({ error: 'Suscripción inválida' }, { status: 400 });
    }

    const usuario = auth.user.name || auth.user.username;
    const { error } = await auth.supabase.from('push_subscriptions').upsert(
      {
        username: usuario,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      { onConflict: 'endpoint' }
    );
    if (error) throw new Error(error.message);

    console.log(`[Push] Suscripción guardada para ${usuario} (${subscription.endpoint.slice(0, 60)}...).`);
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo activar las notificaciones.');
  }
}

// Borra la suscripción (botón "Desactivar avisos", o el navegador la
// invalidó y el cliente detecta que ya no hay permiso).
export async function DELETE(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { endpoint } = await req.json();
    if (!endpoint) return NextResponse.json({ error: 'Falta el endpoint' }, { status: 400 });

    const { error } = await auth.supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo desactivar las notificaciones.');
  }
}
