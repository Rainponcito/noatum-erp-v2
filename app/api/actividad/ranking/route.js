import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile, addDaysISO } from '@/lib/helpers';
import { ANCLA_TURNO_A, ANCLA_TURNO_B, turnoDeEvento, estadoDeCuadrilla } from '@/lib/turnoRotacion';

// Cuántos días hacia atrás cubre cada período (0 = solo hoy).
const PERIOD_DAYS = { dia: 0, semana: 6, mes: 29 };

// 1 punto por movimiento simple (recepción/despacho/reubicación/chequeo/
// carga/descarga de camión) — un protocolo de preservación completo
// implica bastante más trabajo (checklist, instrumentos, evidencias,
// firma), así que pesa más. Carga y descarga de camión van separadas
// (antes un solo "cargaDescarga" mezclado) para poder sacar cada una
// como KPI propio, no solo el total combinado.
const POINTS = { recepciones: 1, despachos: 1, materialesMovidos: 1, protocolos: 3, chequeos: 1, cargaCamion: 1, descargaCamion: 1 };

// Qué campo de CANTIDAD (unidades reales, no cantidad de operaciones)
// acumula cada tipo de evento — información aparte del puntaje, nunca
// suma puntos por sí sola. Un evento sin cantidad natural (ej. un
// protocolo finalizado) simplemente no tiene entrada acá.
const CAMPO_CANTIDAD = { recepciones: 'cantidadRecibida', despachos: 'cantidadDespachada', chequeos: 'cantidadChequeada' };

function statsVacio() {
  return {
    recepciones: 0, despachos: 0, materialesMovidos: 0, protocolos: 0, chequeos: 0, cargaCamion: 0, descargaCamion: 0,
    // Desglose por CANTIDAD real (unidades), no solo cantidad de
    // operaciones — ej. "# Despachos: 12" cuenta guías/movimientos,
    // "Cantidad Despachada: 340" sirve el volumen real que salió.
    cantidadRecibida: 0, cantidadDespachada: 0, cantidadChequeada: 0,
  };
}

function puntosDe(s) {
  return (
    s.recepciones * POINTS.recepciones +
    s.despachos * POINTS.despachos +
    s.materialesMovidos * POINTS.materialesMovidos +
    s.protocolos * POINTS.protocolos +
    s.chequeos * POINTS.chequeos +
    s.cargaCamion * POINTS.cargaCamion +
    s.descargaCamion * POINTS.descargaCamion
  );
}

function totalDe(s) {
  return s.recepciones + s.despachos + s.materialesMovidos + s.protocolos + s.chequeos + s.cargaCamion + s.descargaCamion;
}

// Cálculo completo del avance por turno para un período dado — separado
// de GET() para que la exportación a Excel (ver ./export/route.js) pida
// EXACTAMENTE los mismos números que ve la pantalla, sin duplicar (y
// arriesgar desincronizar) la lógica de agrupación por guía / turno.
export async function computeRanking(supabase, period) {
    const days = PERIOD_DAYS[period] ?? PERIOD_DAYS.semana;
    const hoy = nowChile().fecha;
    const desde = addDaysISO(hoy, -days);

    // `movimientos.fecha` ya es texto Chile, se filtra directo en la base.
    // El resto de las fuentes solo tienen `created_at` (timestamptz) — se
    // trae con un día extra de margen (desfase UTC/Chile) y se filtra
    // exacto en JS con la fecha Chile real de cada fila.
    const margenUTC = new Date(Date.now() - (days + 2) * 86400000).toISOString();

    // usuarios y movimientos son tablas base (existen desde el esquema
    // original) — si esas fallan, algo más de fondo está roto y no tiene
    // sentido seguir. Las otras 4 son de features agregadas después, cada
    // una con su propia migración que se corre a mano en Supabase (ver
    // supabase/migrations/) — si a alguien se le pasó correr una, antes
    // eso tiraba abajo el reporte ENTERO (Promise.all falla si cualquiera
    // de las promesas rechaza). Con esto, la que falta simplemente cuenta
    // 0 en vez de romper el resto que sí está andando.
    const fuenteOpcional = async (tabla, promesa) => {
      try {
        return await promesa;
      } catch (err) {
        console.error(`[ranking] No se pudo leer "${tabla}" (¿falta correr su migración en Supabase?):`, err.message);
        return [];
      }
    };

    const [usuarios, movimientos, cambios, historial, guias, cargasDescargas] = await Promise.all([
      fetchAllRows(() => supabase.from('usuarios').select('username, name, role, avatar')),
      fetchAllRows(() => supabase.from('movimientos').select('id, usuario, tipo, fecha, hora, cantidad, guia, pickingTicket, fmr').gte('fecha', desde)),
      fuenteOpcional('cambios_ubicacion', fetchAllRows(() => supabase.from('cambios_ubicacion').select('usuario, created_at').gte('created_at', margenUTC))),
      fuenteOpcional('protocolo_historial', fetchAllRows(() =>
        supabase
          .from('protocolo_historial')
          .select('protocolo_id, usuario, created_at, tipo_evento')
          .eq('tipo_evento', 'FINALIZACION')
          .gte('created_at', margenUTC)
      )),
      fuenteOpcional('guias_despacho', fetchAllRows(() =>
        supabase.from('guias_despacho').select('id, finalizada_por, finalizada_en').eq('estado', 'FINALIZADO').gte('finalizada_en', margenUTC)
      )),
      fuenteOpcional('cargas_descargas_camion', fetchAllRows(() => supabase.from('cargas_descargas_camion').select('usuario, tipo, created_at').gte('created_at', margenUTC))),
    ]);

    // Cantidad real chequeada (no solo cantidad de guías): suma de
    // "cantidad_verificada" del checklist de cada guía ya finalizada en
    // el período — consulta aparte porque depende de qué guías salieron
    // arriba. Best-effort igual que las demás fuentes opcionales: si
    // guia_chequeo_items no tiene filas para esos ids (o la tabla no
    // existe), el chequeo simplemente cuenta 0 de cantidad sin romper el
    // resto del reporte.
    const guiaIds = guias.map((g) => g.id).filter(Boolean);
    const cantidadPorGuia = new Map();
    if (guiaIds.length) {
      const itemsChequeo = await fuenteOpcional('guia_chequeo_items', fetchAllRows(() =>
        supabase.from('guia_chequeo_items').select('guia_id, cantidad_verificada').in('guia_id', guiaIds)
      ));
      for (const it of itemsChequeo) {
        const actual = cantidadPorGuia.get(it.guia_id) || 0;
        cantidadPorGuia.set(it.guia_id, actual + (Number(it.cantidad_verificada) || 0));
      }
    }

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

    // Recepciones y despachos se cuentan POR GUÍA, no por línea de
    // material (pedido expreso, mismo criterio que el histórico del
    // Excel): todas las líneas de una misma guía/documento hechas por la
    // misma persona EL MISMO DÍA se agrupan en UN solo evento — 1 punto
    // por guía, con la cantidad sumando las unidades de esas líneas.
    //
    // El día va DENTRO de la llave a propósito — bug real que hacía ver
    // "todo mal" en Hoy/Semana/Mes: si una guía se seguía completando en
    // días distintos (recepción parcial, o releída/editada después), sin
    // el día en la llave TODA su actividad se le atribuía al primer día
    // en que apareció, robándole el punto al día/turno que de verdad hizo
    // el trabajo después — Hoy y Semana podían mostrar 0 por una guía que
    // en realidad se siguió trabajando hoy, solo porque alguien la abrió
    // días atrás. Agrupar por guía+día evita eso sin dejar de cumplir "1
    // punto por guía": sigue siendo 1 solo punto por todas las líneas que
    // se cargan juntas en un mismo día.
    //
    // La llave del documento es `guia` en las Entradas y `pickingTicket`
    // (o FMR, si no hay PT) en las Salidas; una línea sin documento no se
    // puede agrupar con nada y cuenta sola, igual que antes.
    const gruposMov = new Map();
    for (const m of movimientos) {
      const cantidad = Number(m.cantidad) || 0;
      let tipo;
      let doc;
      if (m.tipo === 'Entrada') { tipo = 'recepciones'; doc = String(m.guia || '').trim(); }
      else if (m.tipo === 'Salida') { tipo = 'despachos'; doc = String(m.pickingTicket || '').trim() || String(m.fmr || '').trim(); }
      else continue;
      const key = doc ? `${tipo}|${m.usuario}|${m.fecha}|${doc}` : `${tipo}|linea|${m.id}`;
      const g = gruposMov.get(key);
      if (!g) {
        gruposMov.set(key, { usuario: m.usuario, fecha: m.fecha, hora: m.hora, tipo, cantidad });
      } else {
        g.cantidad += cantidad;
        // Mismo día siempre (va en la llave) — solo compite la hora, para
        // clasificar el turno con la más temprana de ese día.
        if (String(m.hora || '') < String(g.hora || '')) g.hora = m.hora;
      }
    }
    for (const g of gruposMov.values()) eventos.push(g);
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
      if (fecha >= desde) eventos.push({ usuario, fecha, hora, tipo: 'chequeos', cantidad: cantidadPorGuia.get(g.id) || 0 });
    }
    for (const cd of cargasDescargas) {
      const { fecha, hora } = nowChile(new Date(cd.created_at));
      if (fecha >= desde) eventos.push({ usuario: cd.usuario, fecha, hora, tipo: cd.tipo === 'carga' ? 'cargaCamion' : 'descargaCamion' });
    }

    const porTurno = { A: statsVacio(), B: statsVacio() };
    const porDiaMap = new Map(); // fecha -> { A: stats, B: stats }
    const porPersonaMap = new Map(); // username -> stats
    // Agrupado por ROL (no por persona) — a diferencia de porPersonaMap
    // (exclusivo de Soporte), este va en la respuesta para cualquiera:
    // muestra qué tanto aportó cada rol como equipo (Operador, Operador
    // de Grúa, Preservación, etc.) sin identificar a nadie individualmente.
    const porRolMap = new Map(); // role -> stats

    for (const ev of eventos) {
      if (!ev.usuario || ev.fecha < desde) continue;
      const turno = turnoDeEvento(ev.fecha, ev.hora);
      const campoCantidad = CAMPO_CANTIDAD[ev.tipo];

      if (!porDiaMap.has(ev.fecha)) porDiaMap.set(ev.fecha, { fecha: ev.fecha, A: statsVacio(), B: statsVacio() });
      if (!porPersonaMap.has(ev.usuario)) porPersonaMap.set(ev.usuario, statsVacio());
      const rol = usuariosByUsername.get(ev.usuario)?.role || 'sin_rol';
      if (!porRolMap.has(rol)) porRolMap.set(rol, statsVacio());

      for (const bucket of [porTurno[turno], porDiaMap.get(ev.fecha)[turno], porPersonaMap.get(ev.usuario), porRolMap.get(rol)]) {
        bucket[ev.tipo] += 1;
        if (campoCantidad) bucket[campoCantidad] += ev.cantidad;
      }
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
      // El desglose por tipo (A/B) va completo, no solo total/puntos —
      // antes solo viajaba el agregado y el gráfico día a día no podía
      // mostrar qué actividad generó esos puntos (¿fue una recepción?
      // ¿un despacho? ¿carga/descarga de camión?), solo el total.
      porDia: Array.from(porDiaMap.values())
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .map((d) => ({
          fecha: d.fecha,
          A: { ...d.A, total: totalDe(d.A), puntos: puntosDe(d.A) },
          B: { ...d.B, total: totalDe(d.B), puntos: puntosDe(d.B) },
        })),
      // Por rol (equipo), no por persona — va para cualquiera que pueda
      // ver este reporte, a diferencia de porPersona (nombres, exclusivo
      // de Soporte más abajo): muestra el aporte de Operador, Operador de
      // Grúa, Preservación, etc., sin exponer quién hizo qué.
      porRol: Array.from(porRolMap.entries())
        .map(([role, s]) => ({ role, ...s, total: totalDe(s), puntos: puntosDe(s) }))
        .sort((a, b) => b.puntos - a.puntos),
    };

    // Detalle nombre por nombre, para todo el que pueda ver este reporte
    // — antes era exclusivo de Soporte, pero se pidió expresamente que el
    // ranking muestre a cada persona con sus puntos.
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

    return respuesta;
}

// Avance por turno (A/B) más el detalle por persona: el marcador principal
// compara equipos, y abajo viaja el ranking nombre por nombre con los
// puntos de cada uno (visible para cualquiera que pueda ver este reporte).
export async function GET(req) {
  const auth = await requireRole(MODULE_ACCESS.ranking);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || 'semana';
    const respuesta = await computeRanking(auth.supabase, period);
    return NextResponse.json(respuesta);
  } catch (err) {
    return serverError(err, 'No se pudo calcular el avance de actividad.');
  }
}
