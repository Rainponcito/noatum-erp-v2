// Helpers de cliente para activar/desactivar notificaciones push del
// navegador — ver public/sw.js (evento 'push') y lib/push/webpush.js
// (envío del lado del servidor).

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export function isPushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
}

export async function getCurrentPushSubscription() {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

// Pide permiso (si hace falta) y crea/guarda la suscripción en el
// servidor. Lanza si el usuario rechaza el permiso o si el navegador no
// soporta push — el llamador decide cómo avisar ese error.
export async function subscribeToPush() {
  if (!isPushSupported()) {
    throw new Error('Este navegador no soporta notificaciones push.');
  }
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!publicKey) {
    throw new Error('Las notificaciones push todavía no están configuradas en el servidor.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('No diste permiso para recibir notificaciones.');
  }

  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  // Si ya había una suscripción del navegador (ej. quedó de antes de
  // rotar las claves VAPID), hay que descartarla y crear una nueva atada
  // a la clave pública actual — reutilizarla manda el envío firmado con
  // una clave privada que el servicio de push ya no reconoce, y el envío
  // falla sin avisar a nadie (solo queda logueado en el servidor). Hay
  // que borrar también la fila vieja del servidor — descartarla solo del
  // lado del navegador la deja huérfana en push_subscriptions, mandando
  // el mismo aviso duplicado para siempre a un endpoint que ya nadie usa.
  if (existing) {
    const oldEndpoint = existing.endpoint;
    await existing.unsubscribe();
    fetch('/api/push/subscribe', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: oldEndpoint }),
    }).catch(() => {});
  }
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });

  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'No se pudo activar las notificaciones');

  return subscription;
}

export async function unsubscribeFromPush() {
  const subscription = await getCurrentPushSubscription();
  if (!subscription) return;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  await fetch('/api/push/subscribe', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  }).catch(() => {});
}
