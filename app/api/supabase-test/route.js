import { NextResponse } from "next/server";
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// diagnóstico manual, ninguna pantalla lo usa. Bloqueado fuera de development
// y exige admin igual — ojo, esto expone filas crudas de la tabla de prueba
export async function GET() {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'No disponible en producción.' }, { status: 403 });
  }
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;

  try {
    const { data, error } = await auth.supabase
      .from("conexion_prueba")
      .select("*");
    if (error) throw error;
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return serverError(err, 'No se pudo verificar la conexión.');
  }
}
