// Service Worker de Noatum ERP — existe con un solo propósito: que la
// app (HTML/JS/CSS) siga disponible si el navegador pierde la señal o
// descarta la pestaña en segundo plano por falta de memoria. Sin esto,
// perder la conexión podía dejar una pestaña "congelada" (sin JS
// corriendo) que no respondía a ningún clic — la cola de sincronización
// offline (ver lib/hooks/useOfflineSync.js) nunca llega a ejecutarse si
// la app ni siquiera puede arrancar.
//
// Los datos (materiales, movimientos, etc.) NUNCA se cachean acá: todo
// lo que pega a /api/** pasa siempre por la red, tal cual — cachear
// respuestas de API arriesgaría mostrar stock/datos desactualizados sin
// que la app lo sepa. Ese trabajo (cola de escritura pendiente en
// localStorage, estado `online`) ya lo resuelve el código de la app; acá
// solo se mantiene viva la "cáscara" (shell) de la aplicación.
//
// Estrategia: cache-as-you-go (sin lista de precache por build id) —
// cada asset del shell que carga con éxito por red queda guardado; si
// una carga posterior falla por falta de red, se sirve la última copia
// buena. No hay manifest de versiones que mantener: el cache se
// refresca solo cada vez que hay señal.
const CACHE_NAME = 'noatum-shell-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))
      );
      await self.clients.claim();
    })()
  );
});

function isShellRequest(url) {
  // Nunca la API (datos dinámicos) ni rutas fuera del propio origen.
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/api/')) return false;
  return true;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // El Cache API solo puede guardar GET — cualquier otro método (POST,
  // PUT, DELETE) se deja pasar sin tocar, tal cual llega.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!isShellRequest(url)) return;

  const isNavigation = request.mode === 'navigate';

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        // La navegación (el documento HTML) SIEMPRE se pide con
        // cache: 'no-store' — sin esto, `fetch()` acá adentro puede
        // devolver una respuesta de la caché HTTP normal del navegador
        // (no de este Service Worker, de la del propio Chrome/Safari)
        // sin tocar la red para nada, y esta lógica "network-first"
        // termina sirviendo HTML viejo (con referencias a JS/CSS de un
        // build anterior) creyendo que es fresco. Justo el bug real
        // detrás de "cerré y volví a abrir el acceso directo y sigue
        // igual" — un PWA instalado no tiene botón de recargar para
        // forzar esto a mano, así que tiene que ser automático acá.
        const fresh = await fetch(request, isNavigation ? { cache: 'no-store' } : undefined);
        // Solo se guarda una respuesta exitosa real — un 4xx/5xx no
        // reemplaza una copia buena anterior en cache.
        if (fresh && fresh.ok) {
          cache.put(request, fresh.clone());
        }
        return fresh;
      } catch (err) {
        const cached = await cache.match(request, { ignoreSearch: isNavigation });
        if (cached) return cached;
        // Sin cache y sin red: para una navegación, mejor la portada ya
        // cacheada (si existe) que un error crudo del navegador.
        if (isNavigation) {
          const shell = await cache.match('/');
          if (shell) return shell;
        }
        throw err;
      }
    })()
  );
});

// Notificaciones push (Web Push) — ver lib/push/webpush.js. El payload
// llega como JSON { title, body, url } armado por el servidor.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Noatum ERP', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Noatum ERP';
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: data.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Clic en la notificación: enfoca una pestaña ya abierta de la app si
// existe, o abre una nueva — nunca dos pestañas nuevas por clics
// repetidos.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })()
  );
});
