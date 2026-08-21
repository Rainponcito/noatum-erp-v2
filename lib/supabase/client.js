import { createClient } from '@supabase/supabase-js';

// cliente con la clave anon, RLS bloquea todo acceso directo a las tablas
// (todo pasa por /api/**). Queda por si algún día se necesita Realtime o Auth del lado cliente.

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
      // implicit a propósito: con PKCE el code_verifier queda en localStorage del
      // browser y una API route de servidor no puede verlo, exchangeCodeForSession
      // falla en silencio. Con implicit los tokens vienen en el fragmento de la URL
      // y este mismo cliente los procesa (ver handleGoogleLogin / oauth-sync)
      flowType: 'implicit',
      detectSessionInUrl: true,
      persistSession: true,
    },
  });
  return cachedClient;
}
