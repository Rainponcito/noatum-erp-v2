import { createClient } from '@supabase/supabase-js';

// Cliente Supabase seguro para el navegador: usa la clave pública
// (publishable/anon). Como las tablas del ERP tienen Row Level Security
// activado sin políticas públicas (ver supabase/schema.sql), esta clave no
// puede leer ni escribir datos del negocio directamente — todo el acceso
// real ocurre a través de las rutas /api/** del servidor. Este cliente
// queda disponible por si en el futuro se necesita alguna función de
// Supabase utilizable desde el cliente (ej. Realtime, Auth).

let cachedClient = null;

export function getSupabaseBrowserClient() {
  if (cachedClient) return cachedClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      'Supabase no está configurado en el cliente. Faltan NEXT_PUBLIC_SUPABASE_URL ' +
      'o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env.local.'
    );
  }

  cachedClient = createClient(url, publishableKey, {
    auth: {
      // Flujo implícito a propósito: el intercambio de código de OAuth
      // (PKCE) necesita el code_verifier guardado en el mismo cliente que
      // originó la redirección — con una API route de servidor como
      // callback, ese verifier (guardado en localStorage del navegador)
      // nunca es accesible del lado del servidor, y exchangeCodeForSession
      // falla en silencio. Con flujo implícito, los tokens vuelven en el
      // fragmento de la URL y este mismo cliente los procesa apenas carga
      // la página (detectSessionInUrl), sin pasar por ningún endpoint de
      // servidor para el intercambio — ver handleGoogleLogin en
      // noatum-spline-login.tsx y /api/auth/oauth-sync para cómo se valida
      // igual el token del lado del servidor antes de crear la sesión propia.
      flowType: 'implicit',
      detectSessionInUrl: true,
      persistSession: true,
    },
  });
  return cachedClient;
}
