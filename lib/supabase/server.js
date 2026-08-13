import { createClient } from '@supabase/supabase-js';


// Cliente Supabase para uso EXCLUSIVO del servidor (API routes en app/api/**).
//
// Usa la service_role key, que ignora Row Level Security. Esto es correcto
// para este proyecto porque el control de acceso por roles (admin /
// operador / auditor) lo maneja la propia aplicación (tabla `usuarios` +
// lógica en las rutas), no Supabase Auth. La clave pública (anon) no tiene
// ningún permiso sobre las tablas (ver supabase/schema.sql), así que toda
// la escritura/lectura real pasa obligatoriamente por este cliente.
//
// IMPORTANTE: este archivo nunca debe importarse desde un componente de
// cliente ("use client") ni desde código que se ejecute en el navegador,
// porque la service_role key no debe llegar nunca al bundle del cliente.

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
