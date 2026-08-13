import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

export async function POST(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS.ejecuciones);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { itemId } = await req.json();
    if (!itemId) {
      return NextResponse.json({ error: 'Debes indicar el material a vincular' }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from('ejecuciones')
      .update({ itemId, vinculo: 'Confirmado', hint: '' })
      .eq('id', id);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo vincular el chequeo con el material.');
  }
}
