import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile, addDaysISO } from '@/lib/helpers';

// Cuántos días hacia atrás cubre cada período (0 = solo hoy).
const PERIOD_DAYS = { dia: 0, semana: 6, mes: 29 };

// 1 punto por movimiento simple (recepción/despacho/reubicación) — un
// protocolo de preservación completo implica bastante más trabajo
// (checklist, instrumentos, evidencias, firma), así que pesa más.
const POINTS = { recepciones: 1, despachos: 1, materialesMovidos: 1, protocolos: 3 };

// Ranking de "quién hace más cosas" — no es una evaluación de desempeño,
// es un contador de volumen operativo por persona para motivar al
// equipo (ver módulo Ranking). Suma 4 fuentes que ya existen en el
// sistema: movimientos (Entrada/Salida), reubicaciones de materiales
// (Mapa de Bodega) y protocolos de preservación finalizados.
export async function GET(req) {
  const auth = await requireRole(MODULE_ACCESS.ranking);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || 'semana';
    const days = PERIOD_DAYS[period] ?? PERIOD_DAYS.semana;
    const hoy = nowChile().fecha;
    const desde = addDaysISO(hoy, -days);

    const supabase = getSupabaseAdmin();

    // `movimientos.fecha` ya es texto 'YYYY-MM-DD' en hora Chile (ver
    // nowChile en helpers.js), así que el filtro se puede aplicar directo
    // en la base. `cambios_ubicacion`/`protocolo_historial` solo tienen
    // `created_at` (timestamptz) — se trae una ventana generosa (día extra
    // de margen para no perder filas por el desfase UTC/Chile) y se filtra
    // exacto en JS con el mismo criterio de fecha Chile que usa el resto
    // de la app.
    const margenUTC = new Date(Date.now() - (days + 2) * 86400000).toISOString();

    const [usuarios, movimientos, cambios, historial] = await Promise.all([
      fetchAllRows(() => supabase.from('usuarios').select('username, name, role, avatar')),
      fetchAllRows(() => supabase.from('movimientos').select('usuario, tipo, fecha').gte('fecha', desde)),
      fetchAllRows(() => supabase.from('cambios_ubicacion').select('usuario, created_at').gte('created_at', margenUTC)),
      fetchAllRows(() =>
        supabase.from('protocolo_historial').select('usuario, created_at, tipo_evento').eq('tipo_evento', 'FINALIZACION').gte('created_at', margenUTC)
      ),
    ]);

    const enRango = (createdAt) => nowChile(new Date(createdAt)).fecha >= desde;

    const stats = new Map();
    const bump = (username, key) => {
      if (!username) return;
      if (!stats.has(username)) stats.set(username, { recepciones: 0, despachos: 0, materialesMovidos: 0, protocolos: 0 });
      stats.get(username)[key] += 1;
    };

    for (const m of movimientos) {
      if (m.tipo === 'Entrada') bump(m.usuario, 'recepciones');
      else if (m.tipo === 'Salida') bump(m.usuario, 'despachos');
    }
    for (const c of cambios) if (enRango(c.created_at)) bump(c.usuario, 'materialesMovidos');
    for (const h of historial) if (enRango(h.created_at)) bump(h.usuario, 'protocolos');

    const usuariosByUsername = new Map(usuarios.map((u) => [u.username, u]));

    const ranking = Array.from(stats.entries())
      .map(([username, s]) => {
        const puntos =
          s.recepciones * POINTS.recepciones +
          s.despachos * POINTS.despachos +
          s.materialesMovidos * POINTS.materialesMovidos +
          s.protocolos * POINTS.protocolos;
        const u = usuariosByUsername.get(username);
        return {
          username,
          name: u?.name || username,
          role: u?.role || null,
          avatar: u?.avatar || null,
          ...s,
          total: s.recepciones + s.despachos + s.materialesMovidos + s.protocolos,
          puntos,
        };
      })
      .sort((a, b) => b.puntos - a.puntos);

    return NextResponse.json({ period, desde, hasta: hoy, ranking });
  } catch (err) {
    return serverError(err, 'No se pudo calcular el ranking de actividad.');
  }
}
