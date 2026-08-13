import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth/requireRole';
import { CLASSIFICATION_ROLES } from '@/lib/permissions';
import { nowChile } from '@/lib/helpers';

const VALID_ESTADOS = ['REQUIERE', 'NO_REQUIERE', 'CONTROL_INVENTARIO'];

// Historial de clasificación de un material (cualquier rol autenticado
// con acceso al Centro de Preservación puede consultarlo — es de solo
// lectura, la escritura está restringida por CLASSIFICATION_ROLES).
export async function GET(req, { params }) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { data, error } = await auth.supabase
      .from('clasificacion_preservacion_historial')
      .select('*')
      .eq('item_id', id)
      .order('id', { ascending: false });
    if (error) throw new Error(error.message);
    return NextResponse.json(data || []);
  } catch (err) {
    return serverError(err);
  }
}

// Clasifica un material como "Sí requiere preservación", "No requiere
// preservación" o "Control de inventario", dejando registro de auditoría (usuario, fecha, hora,
// estado anterior/nuevo, observación). Nunca elimina el material ni su
// historial — marcar "No" solo cambia el campo `clasificacionPreservacion`.
export async function POST(req, { params }) {
  const auth = await requireRole(CLASSIFICATION_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { estado, observacion } = await req.json();

    if (!VALID_ESTADOS.includes(estado)) {
      return NextResponse.json({ error: 'Estado inválido: debe ser REQUIERE, NO_REQUIERE o CONTROL_INVENTARIO' }, { status: 400 });
    }

    const supabase = auth.supabase;
    const { data: item, error: itemErr } = await supabase
      .from('items')
      .select('id, "clasificacionPreservacion"')
      .eq('id', id)
      .maybeSingle();
    if (itemErr) throw new Error(itemErr.message);
    if (!item) {
      return NextResponse.json({ error: 'Material no encontrado' }, { status: 404 });
    }

    const estadoAnterior = item.clasificacionPreservacion || 'PENDIENTE';

    const { error: updateErr } = await supabase
      .from('items')
      .update({ clasificacionPreservacion: estado })
      .eq('id', id);
    if (updateErr) throw new Error(updateErr.message);

    const { fecha, hora } = nowChile();

    const { error: histErr } = await supabase.from('clasificacion_preservacion_historial').insert({
      item_id: id,
      estado_anterior: estadoAnterior,
      estado_nuevo: estado,
      usuario: auth.user.name || auth.user.username,
      fecha,
      hora,
      observacion: observacion || null,
    });
    if (histErr) throw new Error(histErr.message);

    return NextResponse.json({ success: true, clasificacionPreservacion: estado });
  } catch (err) {
    return serverError(err);
  }
}
