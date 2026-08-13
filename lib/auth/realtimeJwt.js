import crypto from 'node:crypto';

// Firma un JWT compatible con Supabase (HS256, mismo secreto del proyecto)
// para que el navegador pueda abrir canales de Supabase Realtime — sin
// esto, Realtime nunca entrega eventos: filtra todo con las mismas
// políticas RLS que el resto de la API, y sin un JWT válido el navegador
// solo cuenta como el rol "anon" (sin ninguna política, ve cero filas).
//
// Esta app no usa Supabase Auth (login propio con cookie + tabla
// `usuarios`, verificado en requireRole.js), así que no hay manera de
// pedirle a Supabase que emita este JWT — se firma acá mismo, DESPUÉS de
// que requireRole() ya validó la sesión y releyó el rol real desde la
// base (nunca a partir de nada que mande el cliente). El claim `role:
// "authenticated"` es el que Supabase usa para elegir el rol de Postgres
// con el que corren las políticas RLS; `app_metadata.app_role` es el rol
// propio del ERP (admin/operador/preservacion) que esas políticas también
// pueden leer con `auth.jwt() -> 'app_metadata' ->> 'app_role'`.
function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function signSupabaseRealtimeJwt({ username, role, expiresInSeconds = 3600 }) {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) {
    throw new Error(
      'Falta SUPABASE_JWT_SECRET. Se obtiene en Supabase → Project Settings → API → JWT Settings → "JWT Secret" (legacy).'
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    aud: 'authenticated',
    role: 'authenticated',
    sub: username,
    app_metadata: { app_role: role },
    iat: now,
    exp: now + expiresInSeconds,
  };

  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  return { token: `${signingInput}.${signature}`, expiresAt: (now + expiresInSeconds) * 1000 };
}
