import { createClient } from '@supabase/supabase-js';


// SOLO servidor. Usa service_role (ignora RLS) porque el control de roles
// (admin/operador/auditor) lo hace la app, no Supabase Auth.
//
// nunca importar esto desde un componente "use client" — la key no puede
// llegar al bundle del navegador

let cachedClient = null;

export function getSupabaseAdmin() {
  if (cachedClient) return cachedClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Supabase no está configurado. Faltan variables de entorno: ' +
      (!url ? 'NEXT_PUBLIC_SUPABASE_URL ' : '') +
      (!serviceRoleKey ? 'SUPABASE_SERVICE_ROLE_KEY ' : '') +
      '— agrégalas en .env.local (ver .env.example). La service_role key se ' +
      'obtiene en Supabase → Project Settings → API → service_role.'
    );
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return cachedClient;
}
