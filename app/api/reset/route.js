import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// NOTA DE MIGRACIÓN: la versión original de este endpoint ejecutaba
// scripts/seed.mjs como subproceso, el cual leía datos de siembra desde
// un archivo local fijo en la máquina del desarrollador
// (C:/Users/.../noatum_erp.jsx) que no forma parte del proyecto ni de
// ningún despliegue. Esa lógica ya no funcionaba fuera de esa máquina, y
// además no es viable en Vercel (no se pueden lanzar subprocesos de Node
// arbitrarios en producción). Ningún componente de la interfaz llama a
// este endpoint.
//
// Se reemplaza por una limpieza directa de las tablas transaccionales vía
// Supabase (mismo alcance que el DELETE FROM de seed.mjs: catalogos,
// items, ejecuciones, movimientos, fotos — y sus tablas dependientes).
// No vuelve a sembrar datos de ejemplo porque el archivo fuente original
// no está disponible.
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
  // Este endpoint borra prácticamente toda la base operativa. Ningún
  // componente de la interfaz lo llama (ver nota arriba) — se bloquea por
  // completo fuera de development y, aun en development, exige sesión de
  // administrador, para que nunca pueda dispararse por accidente contra
  // datos reales.
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Esta operación no está disponible en producción.' }, { status: 403 });
  }
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;

  try {
    for (const tabla of TABLAS_A_LIMPIAR) {
      // "id is not null" es siempre verdadero para estas tablas (id es su
      // propia primary key), así que equivale a "borra todas las filas".
      const { error } = await auth.supabase.from(tabla).delete().not('id', 'is', null);
      if (error) throw error;
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo limpiar la base de datos.');
  }
}
