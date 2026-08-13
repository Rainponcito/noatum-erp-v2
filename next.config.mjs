/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  async headers() {
    return [
      {
        // Cabeceras de seguridad base para TODA la app. No incluye
        // Content-Security-Policy a propósito: una CSP mal calibrada a
        // ciegas (sin poder probarla contra el login con Google, los
        // websockets de Supabase Realtime y el Service Worker de
        // notificaciones push en producción real) puede romper esos
        // flujos en vez de protegerlos — se deja para un cambio aparte,
        // probado con calma.
        source: '/(.*)',
        headers: [
          // Evita que el navegador "adivine" el tipo de un archivo
          // distinto al declarado (vector clásico para colar JS
          // ejecutable disfrazado de otra cosa, ej. una foto subida).
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // Nadie debe poder embeber esta app en un <iframe> de otro
          // sitio (clickjacking: superponer botones invisibles encima
          // de los reales para hacer clic "en tu nombre").
          { key: 'X-Frame-Options', value: 'DENY' },
          // No filtrar la URL completa (con posibles IDs/tokens en la
          // query) como Referer al navegar hacia un sitio externo.
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Cámara/ubicación solo para esta misma app (los usa de
          // verdad: evidencias fotográficas y Mapa de Bodega/GPS) —
          // nunca para un iframe de tercero embebido. Sin micrófono en
          // ningún lado de la app, así que va bloqueado del todo.
          { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(self), microphone=()' },
          // Fuerza HTTPS en el navegador durante 2 años, incluidos
          // subdominios, para las próximas visitas — Vercel ya redirige
          // a HTTPS, esto además evita el primer request en texto plano.
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
      {
        // El Service Worker (ver public/sw.js) nunca debe servirse desde
        // una caché HTTP intermedia — si el navegador tarda en detectar
        // un archivo nuevo, el usuario queda atrapado en la lógica vieja
        // de offline hasta que esa caché expire por su cuenta.
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
      },
    ];
  },
};

export default nextConfig;
