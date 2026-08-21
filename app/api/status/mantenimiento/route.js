import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { getMantenimiento } from '@/lib/server/mantenimiento';

export const dynamic = 'force-dynamic';

// sin sesión a propósito, el login necesita saber esto antes de autenticar
export async function GET() {
  const mant = await getMantenimiento(getSupabaseAdmin());
  return NextResponse.json(mant);
}
