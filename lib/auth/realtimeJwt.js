import crypto from 'node:crypto';

// sin JWT válido, Realtime cuenta el navegador como rol "anon" y las políticas RLS
// no dejan ver nada. Esta app no usa Supabase Auth (login propio, ver requireRole.js),
// así que el JWT se firma acá mismo — siempre DESPUÉS de que requireRole ya validó
// la sesión y releyó el rol real desde la base.
// role:"authenticated" es lo que usa Supabase para elegir el rol de Postgres;
// app_metadata.app_role es el rol propio del ERP, leíble en RLS con auth.jwt()->'app_metadata'->>'app_role'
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
