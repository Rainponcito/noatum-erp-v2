import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile, addDaysISO } from '@/lib/helpers';
import { ANCLA_TURNO_A, ANCLA_TURNO_B, turnoDeEvento, estadoDeCuadrilla } from '@/lib/turnoRotacion';

// Cuántos días hacia atrás cubre cada período (0 = solo hoy).
const PERIOD_DAYS = { dia: 0, semana: 6, mes: 29 };

// 1 punto por movimiento simple; un protocolo pesa más (checklist, instrumentos,
// evidencias, firma). Carga y descarga van separadas para tener KPI propio de cada una.
const POINTS = { recepciones: 1, despachos: 1, materialesMovidos: 1, protocolos: 3, chequeos: 1, cargaCamion: 1, descargaCamion: 1 };

// campo de cantidad (unidades reales) por tipo de evento, aparte del puntaje.
// eventos sin cantidad natural (protocolo finalizado) no tienen entrada acá.
const CAMPO_CANTIDAD = { recepciones: 'cantidadRecibida', despachos: 'cantidadDespachada', chequeos: 'cantidadChequeada' };

function statsVacio() {
  return {
    recepciones: 0, despachos: 0, materialesMovidos: 0, protocolos: 0, chequeos: 0, cargaCamion: 0, descargaCamion: 0,
    // ojo: "# Despachos" cuenta guías, "Cantidad Despachada" es volumen real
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

// Separado de GET() para que ./export/route.js pida los mismos números sin duplicar la lógica.
export async function computeRanking(supabase, period) {
    const days = PERIOD_DAYS[period] ?? PERIOD_DAYS.semana;
    const hoy = nowChile().fecha;
    const desde = addDaysISO(hoy, -days);

    // `movimientos.fecha` ya es texto Chile, filtro directo en la base. El resto
    // solo tiene created_at (timestamptz), así que traigo con margen extra y filtro
    // en JS con la fecha Chile real de cada fila.
    const margenUTC = new Date(Date.now() - (days + 2) * 86400000).toISOString();

    // usuarios y movimientos son tablas base, si fallan hay algo roto de fondo.
    // Las otras 4 tienen su propia migración manual en supabase/migrations/ — si falta
    // correr alguna, que cuente 0 en vez de tirar abajo todo el reporte.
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

    // suma cantidad_verificada del checklist por guía finalizada. Depende de qué
    // guías salieron arriba, por eso va aparte. Best-effort igual que las demás.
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

    // reabrir un protocolo (/api/protocolos/[id]/reabrir) no borra el evento
    // FINALIZACION viejo, solo agrega REAPERTURA. Sin este filtro un protocolo
    // reabierto seguía sumando puntos de un cierre que ya no vale.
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
    // guias_despacho.finalizada_por guarda el NOMBRE, no username (a diferencia de
    // movimientos/cambios_ubicacion/protocolo_historial). Se resuelve para no duplicar entrada.
    const usernameByName = new Map(usuarios.map((u) => [u.name, u.username]));

    // eventos normalizados a {usuario, fecha, hora, tipo}, ya en hora Chile.
    const eventos = [];

    // Recepciones y despachos cuentan POR GUÍA, no por línea: todas las líneas de
    // una misma guía/documento, misma persona, mismo día, se agrupan en un evento.
    //
    // ojo con esto: el día va DENTRO de la llave a propósito. Sin eso, una guía
    // completada en días distintos (recepción parcial, o editada después) le
    // atribuía TODA su actividad al primer día que apareció — Hoy/Semana podían
    // mostrar 0 aunque se hubiera trabajado hoy, solo porque alguien la abrió antes.
    //
    // llave del documento: `guia` en Entradas, `pickingTicket` (o FMR) en Salidas.
    // sin documento, la línea cuenta sola.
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
        // mismo día siempre (va en la llave), solo compite la hora más temprana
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
    const porRolMap = new Map(); // role -> stats, agregado sin identificar personas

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
      // desglose completo por tipo, no solo total/puntos, para que el gráfico
      // día a día pueda mostrar qué actividad generó los puntos
      porDia: Array.from(porDiaMap.values())
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .map((d) => ({
          fecha: d.fecha,
          A: { ...d.A, total: totalDe(d.A), puntos: puntosDe(d.A) },
          B: { ...d.B, total: totalDe(d.B), puntos: puntosDe(d.B) },
        })),
      porRol: Array.from(porRolMap.entries())
        .map(([role, s]) => ({ role, ...s, total: totalDe(s), puntos: puntosDe(s) }))
        .sort((a, b) => b.puntos - a.puntos),
    };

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

// Avance por turno A/B más el detalle nombre por nombre.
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
