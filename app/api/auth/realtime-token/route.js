import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { signSupabaseRealtimeJwt } from '@/lib/auth/realtimeJwt';

// Token de corta duración para que el navegador autentique el cliente de
// Supabase Realtime (`supabase.realtime.setAuth(token)`). Cualquier rol
// autenticado puede pedir el suyo — el rol real siempre sale de
// requireRole() (que lo relee de la tabla `usuarios`), nunca de nada que
// mande el cliente, así que el JWT firmado refleja el rol verdadero del
// usuario y las políticas RLS de Realtime confían en eso.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  try {
    const { token, expiresAt } = signSupabaseRealtimeJwt({
      username: auth.user.username,
      role: auth.user.role,
    });
    return NextResponse.json({ token, expiresAt });
  } catch (err) {
    return serverError(err, 'No se pudo generar el token de sincronización en tiempo real.');
  }
}
