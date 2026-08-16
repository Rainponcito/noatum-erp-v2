import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';

// Marca que la sesión actual ya terminó o saltó el tutorial de bienvenida
// (ver components/ui/TourGuide.jsx) — así no vuelve a arrancar solo en el
// próximo login. Si la columna todavía no existe (migración no corrida),
// no se rompe nada: el tutorial simplemente se sigue viendo/saltando cada
// vez hasta que se corra la migración.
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
