import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { getMantenimiento } from '@/lib/server/mantenimiento';

export const dynamic = 'force-dynamic';

// Estado público del modo mantenimiento — SIN sesión a propósito: la
// pantalla de login necesita saber si mostrar la pantalla de mantenimiento
// antes de que nadie se autentique. Solo revela prendido/apagado y el
// mensaje que Soporte quiso mostrar, nada sensible.
export async function GET() {
  const mant = await getMantenimiento(getSupabaseAdmin());
  return NextResponse.json(mant);
}
