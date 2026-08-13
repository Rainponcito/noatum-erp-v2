import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('usuarios').select('username').limit(1);
    if (error) throw error;
    return NextResponse.json({ online: true, database: 'postgresql-supabase' });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ online: false, error: 'No se pudo verificar el estado del servicio.' }, { status: 500 });
  }
}
