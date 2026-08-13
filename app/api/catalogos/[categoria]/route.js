import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Agregar un valor de catálogo lo hace cualquier rol autenticado desde sus
// propios formularios (proveedores/ubicaciones en Recepción, turnos en
// Preservación, etc.). Eliminar valores es tarea de administración.
export async function POST(req, { params }) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { categoria } = await params;
    const { valor, codigo } = await req.json();
    if (!valor || !String(valor).trim()) {
      return NextResponse.json({ error: 'El valor a agregar es obligatorio' }, { status: 400 });
    }

    // INSERT OR IGNORE: si ya existe la pareja (categoria, valor), no hace nada.
    // codigo es opcional — solo lo usan categorías tipo nomenclatura
    // (ej. trabajosRealizados: "L" para Limpieza).
    const { error } = await auth.supabase
      .from('catalogos')
      .upsert(
        { categoria, valor: String(valor).trim(), codigo: codigo ? String(codigo).trim() : null },
        { onConflict: 'categoria,valor', ignoreDuplicates: true }
      );
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo agregar el valor al catálogo.');
  }
}

export async function DELETE(req, { params }) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { categoria } = await params;
    const { searchParams } = new URL(req.url);
    const valor = searchParams.get('valor');
    if (!valor) {
      return NextResponse.json({ error: 'Falta el valor a eliminar' }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from('catalogos')
      .delete()
      .eq('categoria', categoria)
      .eq('valor', valor);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar el valor del catálogo.');
  }
}
