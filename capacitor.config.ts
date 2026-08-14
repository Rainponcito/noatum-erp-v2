import type { CapacitorConfig } from '@capacitor/cli';

// La app nativa NO empaqueta el build de Next.js adentro: el WebView
// carga directo la URL de producción (server.url) — mismo patrón que ya
// usa el Service Worker de la PWA (public/sw.js), pero ahora en un
// binario real de iOS/Android en vez de una pestaña de navegador. Esto
// es obligatorio acá porque la app tiene rutas /api/** server-side (auth
// por cookie, Supabase, etc.) — un export estático (`next export`)
// rompería todo eso.
//
// Para desarrollar apuntando al servidor local en vez de producción,
// comenta la URL de abajo y descomenta la de localhost (con la IP de tu
// red local, no "localhost", para que el celular físico la encuentre).
const PROD_URL = 'https://noatum-erp-v2.vercel.app';
// const DEV_URL = 'http://192.168.1.X:3000';

const config: CapacitorConfig = {
  appId: 'com.noatum.erp',
  appName: 'Noatum ERP',
  webDir: 'www',
  server: {
    url: PROD_URL,
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
