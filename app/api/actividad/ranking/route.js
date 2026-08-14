import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, hasAdminAccess } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile, addDaysISO, diffDaysISO } from '@/lib/helpers';

// Cuántos días hacia atrás cubre cada período (0 = solo hoy).
const PERIOD_DAYS = { dia: 0, semana: 6, mes: 29 };

// 1 punto por movimiento simple (recepción/despacho/reubicación/chequeo/
// carga/descarga) — un protocolo de preservación completo implica
// bastante más trabajo (checklist, instrumentos, evidencias, firma), así
// que pesa más.
const POINTS = { recepciones: 1, despachos: 1, materialesMovidos: 1, protocolos: 3, chequeos: 1, cargaDescarga: 1 };

// Rotación real de la bodega: 8x6 (8 días trabajando, 6 descansando),
// jornada 07:00-19:00 — NO es turno día/noche, son dos cuadrillas que se
// turnan qué días trabajan. El día de entrega de turno es COMPARTIDO
// entre ambas: la cuadrilla saliente trabaja esa mañana hasta las 13:00
// (termina ahí su día 8) y la entrante arranca su día 1 a las 13:00 ese
// mismo día calendario — confirmado con el cliente: Turno A arrancó el
// 12 de agosto, entregó el turno el 19 a las 13:00. Si la rotación real
// alguna vez se desincroniza de este cálculo (cambios excepcionales,
// feriados, etc.), hay que avisar para actualizar ANCLA_TURNO_A.
const ANCLA_TURNO_A = '2026-08-12';
const DIAS_TRABAJO = 8;
const CICLO_TOTAL = 14; // 8 trabajo + 6 descanso
const HORA_ENTREGA_TURNO = 13;
// El día 8 de un bloque ES el día 1 del otro (se comparten, no son
// fechas separadas) — por eso el desfase entre anclas es DIAS_TRABAJO-1
// y no DIAS_TRABAJO: Turno B "día 1" cae el 19/8, el mismo día en que
// Turno A tiene su "día 8".
const ANCLA_TURNO_B = addDaysISO(ANCLA_TURNO_A, DIAS_TRABAJO - 1);

function diaDeCiclo(fecha, ancla) {
  const diff = diffDaysISO(fecha, ancla);
  return ((diff % CICLO_TOTAL) + CICLO_TOTAL) % CICLO_TOTAL;
}

// A qué cuadrilla le corresponde un evento puntual (fecha + hora). Los
// 12 días "de en medio" de cada bloque son inequívocos; los 2 días de
// entrega de turno por ciclo (el día 8 de un lado = día 1 del otro) se
// resuelven por hora: antes de las 13:00 es la cuadrilla saliente,
// desde las 13:00 la entrante.
function turnoDeEvento(fecha, hora) {
  const dia = diaDeCiclo(fecha, ANCLA_TURNO_A); // 0 = día 1 de A, 7 = día 8 de A (== día 1 de B)
  const h = Number(String(hora).slice(0, 2));
  if (dia >= 1 && dia <= 6) return 'A'; // días 2-7 de A, sin ambigüedad
  if (dia >= 8 && dia <= 13) return 'B'; // días 2-7 de B, sin ambigüedad
  if (dia === 7) return h < HORA_ENTREGA_TURNO ? 'A' : 'B'; // entrega A -> B
  return h < HORA_ENTREGA_TURNO ? 'B' : 'A'; // dia === 0: entrega B -> A
}

// Para mostrar en pantalla algo como "Turno A · día 3 de 8" o "Turno B ·
// descansa, vuelve en 4 días" — el mismo dato que el cliente ya usa para
// saber si hoy le toca trabajar, expresado en días en vez de en bruto.
function estadoDeCuadrilla(fecha, ancla) {
  const dia = diaDeCiclo(fecha, ancla);
  if (dia < DIAS_TRABAJO) {
    return { enTurno: true, dia: dia + 1, deDias: DIAS_TRABAJO };
  }
  return { enTurno: false, diasParaVolver: CICLO_TOTAL - dia };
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

    // `movimientos.fecha` ya es texto Chile, se filtra directo en la base.
    // El resto de las fuentes solo tienen `created_at` (timestamptz) — se
    // trae con un día extra de margen (desfase UTC/Chile) y se filtra
    // exacto en JS con la fecha Chile real de cada fila.
    const margenUTC = new Date(Date.now() - (days + 2) * 86400000).toISOString();

    const [usuarios, movimientos, cambios, historial, guias, cargasDescargas] = await Promise.all([
      fetchAllRows(() => supabase.from('usuarios').select('username, name, role, avatar')),
      fetchAllRows(() => supabase.from('movimientos').select('usuario, tipo, fecha, hora').gte('fecha', desde)),
      fetchAllRows(() => supabase.from('cambios_ubicacion').select('usuario, created_at').gte('created_at', margenUTC)),
      fetchAllRows(() =>
        supabase
          .from('protocolo_historial')
          .select('protocolo_id, usuario, created_at, tipo_evento')
          .eq('tipo_evento', 'FINALIZACION')
          .gte('created_at', margenUTC)
      ),
      fetchAllRows(() =>
        supabase.from('guias_despacho').select('finalizada_por, finalizada_en').eq('estado', 'FINALIZADO').gte('finalizada_en', margenUTC)
      ),
      fetchAllRows(() => supabase.from('cargas_descargas_camion').select('usuario, created_at').gte('created_at', margenUTC)),
    ]);

    // Reabrir un protocolo (ver /api/protocolos/[id]/reabrir) inserta un
    // evento REAPERTURA en el historial pero NUNCA borra ni invalida el
    // FINALIZACION anterior — sin este filtro, un protocolo reabierto
    // seguía sumando puntos de un cierre que ya no es válido. Solo cuenta
    // si el protocolo sigue FINALIZADO/APROBADO ahora mismo; si está
    // REABIERTO (o cualquier otro estado), su vieja finalización se
    // descarta acá.
    const protocoloIds = [...new Set(historial.map((h) => h.protocolo_id).filter(Boolean))];
    const protocolosFinalizadosAhora = new Set();
    if (protocoloIds.length) {
      const { data: protocolosActuales, error: protocolosErr } = await supabase
        .from('protocolos_preservacion')
        .select('id, estado')
        .in('id', protocoloIds);
      if (protocolosErr) throw new Error(protocolosErr.message);
      for (const p of protocolosActuales || []) {
        if (p.estado === 'FINALIZADO' || p.estado === 'APROBADO') protocolosFinalizadosAhora.add(p.id);
      }
    }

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
      if (!protocolosFinalizadosAhora.has(h.protocolo_id)) continue;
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
    const porDiaMap = new Map(); // fecha -> { A: stats, B: stats }
    const porPersonaMap = new Map(); // username -> stats

    for (const ev of eventos) {
      if (!ev.usuario || ev.fecha < desde) continue;
      const turno = turnoDeEvento(ev.fecha, ev.hora);

      porTurno[turno][ev.tipo] += 1;

      if (!porDiaMap.has(ev.fecha)) porDiaMap.set(ev.fecha, { fecha: ev.fecha, A: statsVacio(), B: statsVacio() });
      porDiaMap.get(ev.fecha)[turno][ev.tipo] += 1;

      if (!porPersonaMap.has(ev.usuario)) porPersonaMap.set(ev.usuario, statsVacio());
      porPersonaMap.get(ev.usuario)[ev.tipo] += 1;
    }

    const respuesta = {
      period,
      desde,
      hasta: hoy,
      estado: {
        A: estadoDeCuadrilla(hoy, ANCLA_TURNO_A),
        B: estadoDeCuadrilla(hoy, ANCLA_TURNO_B),
      },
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
    if (hasAdminAccess(auth.user.role)) {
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
