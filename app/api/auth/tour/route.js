import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';

// marca el tutorial (TourGuide.jsx) como visto/saltado. si la columna no
// existe todavía no rompe nada, solo sigue mostrándose cada vez
export async function POST() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    await auth.supabase
      .from('usuarios')
      .update({ tour_completado: true })
      .eq('username', auth.user.username);
  } catch {}
  return NextResponse.json({ success: true });
}
