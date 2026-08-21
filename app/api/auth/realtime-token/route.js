import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { signSupabaseRealtimeJwt } from '@/lib/auth/realtimeJwt';

// token corto para supabase.realtime.setAuth(token). el rol viene de
// requireRole() (relee la tabla usuarios), nunca del cliente, así que las
// políticas RLS de Realtime pueden confiar en el JWT firmado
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
