import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';

export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { data: rows, error } = await auth.supabase.from('catalogos').select('categoria, codigo, valor');
    if (error) throw error;

    // se mantiene { categoria: [valor, ...] } para no romper los dropdowns
    // existentes; el código va aparte en withCodes para quien lo necesite
    const map = {};
    const withCodes = {};
    for (const r of rows) {
      if (!map[r.categoria]) map[r.categoria] = [];
      map[r.categoria].push(r.valor);
      if (r.codigo) {
        if (!withCodes[r.categoria]) withCodes[r.categoria] = [];
        withCodes[r.categoria].push({ codigo: r.codigo, valor: r.valor });
      }
    }
    return NextResponse.json({ ...map, __withCodes: withCodes });
  } catch (err) {
    return serverError(err, 'No se pudieron obtener los catálogos.');
  }
}
