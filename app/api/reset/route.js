import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// limpia las tablas transaccionales directo vía Supabase (no ejecuta
// scripts/seed.mjs, eso dependía de un archivo local que ya no existe).
// no siembra datos de ejemplo, solo borra. ningún componente llama esto.
const TABLAS_A_LIMPIAR = [
  'evidencias_preservacion',
  'preservaciones',
  'programas_preservacion',
  'evidencias',
  'fotos',
  'movimientos',
  'ejecuciones',
  'items',
  'catalogos',
];

export async function POST() {
  // borra prácticamente toda la base operativa: bloqueado fuera de
  // development, y ahí igual exige sesión de admin
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Esta operación no está disponible en producción.' }, { status: 403 });
  }
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;

  try {
    for (const tabla of TABLAS_A_LIMPIAR) {
      // truco para "delete all": id nunca es null, así que el filtro no filtra nada
      const { error } = await auth.supabase.from(tabla).delete().not('id', 'is', null);
      if (error) throw error;
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo limpiar la base de datos.');
  }
}
