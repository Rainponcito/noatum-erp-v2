import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile, addDaysISO } from '@/lib/helpers';

// Cuántos días hacia atrás cubre cada período (0 = solo hoy).
const PERIOD_DAYS = { dia: 0, semana: 6, mes: 29 };

// 1 punto por movimiento simple (recepción/despacho/reubicación/chequeo/
// carga/descarga) — un protocolo de preservación completo implica
// bastante más trabajo (checklist, instrumentos, evidencias, firma), así
// que pesa más.
const POINTS = { recepciones: 1, despachos: 1, materialesMovidos: 1, protocolos: 3, chequeos: 1, cargaDescarga: 1 };

const TURNO_INICIO_DIA = 7; // 07:00 arranca Turno A (día)
const TURNO_INICIO_NOCHE = 19; // 19:00 arranca Turno B (noche)

// Clasifica una hora Chile ('HH:MM:SS' o 'HH:MM') en Turno A (día,
// 07:00-19:00) o Turno B (noche, 19:00-07:00). La franja 00:00-06:59 es
// la cola del turno de noche que arrancó la tarde ANTERIOR, así que esas
// horas cuentan para la fecha de ayer, no la de hoy — si no, el avance
// del Turno B quedaría partido en dos días distintos cada madrugada.
function clasificarTurno(fecha, hora) {
  const h = Number(String(hora).slice(0, 2));
  if (h >= TURNO_INICIO_DIA && h < TURNO_INICIO_NOCHE) {
    return { turno: 'A', fechaTurno: fecha };
  }
  return { turno: 'B', fechaTurno: h < TURNO_INICIO_DIA ? addDaysISO(fecha, -1) : fecha };
}

function statsVacio() {
  return { recepciones: 0, despachos: 0, materialesMovidos: 0, protocolos: 0, chequeos: 0, cargaDescarga: 0 };
}

function puntosDe(s) {
  return (
    s.recepciones * POINTS.recepciones +
    s.despachos * POINTS.despachos +
    s.materialesMovidos * POINTS.materialesMovidos +
    s.protocolos * POINTS.protocolos +
    s.chequeos * POINTS.chequeos +
    s.cargaDescarga * POINTS.cargaDescarga
  );
}

function totalDe(s) {
  return s.recepciones + s.despachos + s.materialesMovidos + s.protocolos + s.chequeos + s.cargaDescarga;
}

// Avance por turno (A/B) — reemplaza el ranking nombre por nombre: comparar
// equipos en vez de personas evita que el marcador se sienta como una
// evaluación individual entre compañeros. El detalle por persona sigue
// existiendo pero solo se devuelve si quien pide el reporte es Admin.
export async function GET(req) {
  const auth = await requireRole(MODULE_ACCESS.ranking);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || 'semana';
    const days = PERIOD_DAYS[period] ?? PERIOD_DAYS.semana;
    const hoy = nowChile().fecha;
    const desde = addDaysISO(hoy, -days);

    const supabase = auth.supabase;

    // Igual criterio que antes: `movimientos.fecha` ya es texto Chile, se
    // filtra directo en la base. `cambios_ubicacion`/`protocolo_historial`
    // solo tienen `created_at` (timestamptz) — se trae con un día extra de
    // margen (por el desfase UTC/Chile y porque un evento de madrugada
    // puede pertenecer al turno del día anterior) y se filtra exacto en JS.
    const margenUTC = new Date(Date.now() - (days + 2) * 86400000).toISOString();

    const [usuarios, movimientos, cambios, historial, guias, cargasDescargas] = await Promise.all([
      fetchAllRows(() => supabase.from('usuarios').select('username, name, role, avatar')),
      fetchAllRows(() => supabase.from('movimientos').select('usuario, tipo, fecha, hora').gte('fecha', desde)),
      fetchAllRows(() => supabase.from('cambios_ubicacion').select('usuario, created_at').gte('created_at', margenUTC)),
      fetchAllRows(() =>
        supabase.from('protocolo_historial').select('usuario, created_at, tipo_evento').eq('tipo_evento', 'FINALIZACION').gte('created_at', margenUTC)
      ),
      fetchAllRows(() =>
        supabase.from('guias_despacho').select('finalizada_por, finalizada_en').eq('estado', 'FINALIZADO').gte('finalizada_en', margenUTC)
      ),
      fetchAllRows(() => supabase.from('cargas_descargas_camion').select('usuario, created_at').gte('created_at', margenUTC)),
    ]);

    const usuariosByUsername = new Map(usuarios.map((u) => [u.username, u]));
    // `guias_despacho.finalizada_por` guarda el NOMBRE (no el username,
    // a diferencia de movimientos/cambios_ubicacion/protocolo_historial
    // — así lo usa la lógica de permisos de Guías a Chequear, no se toca
    // acá). Se resuelve a username para que el chequeo se sume a la
    // misma persona que sus otras acciones, en vez de crear una entrada
    // duplicada en el detalle por admin.
    const usernameByName = new Map(usuarios.map((u) => [u.name, u.username]));

    // Normaliza las fuentes a una sola lista de eventos {usuario, fecha,
    // hora, tipo}, ya en hora Chile, para clasificarlos todos igual.
    const eventos = [];
    for (const m of movimientos) {
      if (m.tipo === 'Entrada') eventos.push({ usuario: m.usuario, fecha: m.fecha, hora: m.hora, tipo: 'recepciones' });
      else if (m.tipo === 'Salida') eventos.push({ usuario: m.usuario, fecha: m.fecha, hora: m.hora, tipo: 'despachos' });
    }
    for (const c of cambios) {
      const { fecha, hora } = nowChile(new Date(c.created_at));
      if (fecha >= desde) eventos.push({ usuario: c.usuario, fecha, hora, tipo: 'materialesMovidos' });
    }
    for (const h of historial) {
      const { fecha, hora } = nowChile(new Date(h.created_at));
      if (fecha >= desde) eventos.push({ usuario: h.usuario, fecha, hora, tipo: 'protocolos' });
    }
    for (const g of guias) {
      if (!g.finalizada_por || !g.finalizada_en) continue;
      const { fecha, hora } = nowChile(new Date(g.finalizada_en));
      const usuario = usernameByName.get(g.finalizada_por) || g.finalizada_por;
      if (fecha >= desde) eventos.push({ usuario, fecha, hora, tipo: 'chequeos' });
    }
    for (const cd of cargasDescargas) {
      const { fecha, hora } = nowChile(new Date(cd.created_at));
      if (fecha >= desde) eventos.push({ usuario: cd.usuario, fecha, hora, tipo: 'cargaDescarga' });
    }

    const porTurno = { A: statsVacio(), B: statsVacio() };
    const porDiaMap = new Map(); // fechaTurno -> { A: stats, B: stats }
    const porPersonaMap = new Map(); // username -> stats

    for (const ev of eventos) {
      if (!ev.usuario) continue;
      const { turno, fechaTurno } = clasificarTurno(ev.fecha, ev.hora);
      if (fechaTurno < desde) continue; // la cola de un turno B que arrancó antes del rango pedido

      porTurno[turno][ev.tipo] += 1;

      if (!porDiaMap.has(fechaTurno)) porDiaMap.set(fechaTurno, { fecha: fechaTurno, A: statsVacio(), B: statsVacio() });
      porDiaMap.get(fechaTurno)[turno][ev.tipo] += 1;

      if (!porPersonaMap.has(ev.usuario)) porPersonaMap.set(ev.usuario, statsVacio());
      porPersonaMap.get(ev.usuario)[ev.tipo] += 1;
    }

    const respuesta = {
      period,
      desde,
      hasta: hoy,
      porTurno: {
        A: { ...porTurno.A, total: totalDe(porTurno.A), puntos: puntosDe(porTurno.A) },
        B: { ...porTurno.B, total: totalDe(porTurno.B), puntos: puntosDe(porTurno.B) },
      },
      porDia: Array.from(porDiaMap.values())
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .map((d) => ({
          fecha: d.fecha,
          A: { total: totalDe(d.A), puntos: puntosDe(d.A) },
          B: { total: totalDe(d.B), puntos: puntosDe(d.B) },
        })),
    };

    // El detalle nombre por nombre solo viaja al cliente si quien pregunta
    // es Admin — el resto del equipo solo ve el marcador por turno.
    if (auth.user.role === 'admin') {
      respuesta.porPersona = Array.from(porPersonaMap.entries())
        .map(([username, s]) => {
          const u = usuariosByUsername.get(username);
          return {
            username,
            name: u?.name || username,
            role: u?.role || null,
            avatar: u?.avatar || null,
            ...s,
            total: totalDe(s),
            puntos: puntosDe(s),
          };
        })
        .sort((a, b) => b.puntos - a.puntos);
    }

    return NextResponse.json(respuesta);
  } catch (err) {
    return serverError(err, 'No se pudo calcular el avance de actividad.');
  }
}
