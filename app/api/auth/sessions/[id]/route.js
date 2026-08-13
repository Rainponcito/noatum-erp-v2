import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';

// Cierra remotamente UNA sesión puntual desde la lista de "Sesiones" — el
// filtro `.eq('username', ...)` es lo que impide que alguien cierre la
// sesión de otra persona adivinando o probando ids ajenos.
export async function DELETE(request, { params }) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { data, error } = await auth.supabase
      .from('sesiones_activas')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .eq('username', auth.user.username)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'Esa sesión no existe o ya estaba cerrada.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo cerrar esa sesión.');
  }
}
