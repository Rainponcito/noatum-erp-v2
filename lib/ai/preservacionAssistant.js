import { normalizeSearchText, formatDisplay, computeStock, computeEstadoStock, displayNoatumCode } from '@/lib/helpers';

// Saca un código tipo "NTM-000123" o "PRE-2026-000015" de CUALQUIER parte
// de una oración natural ("che, dame info del material NTM-000123 porfa")
// — antes esto exigía que la consulta ENTERA fuera el código, así que
// nunca funcionaba escrito como pregunta normal, solo pegando el código
// pelado. Se normaliza a mayúsculas sin separadores para comparar contra
// los campos de la base (que tampoco los llevan de forma consistente).
function extractCode(text) {
  const m = String(text || '').match(/\b[a-z]{2,6}(?:-?\d{2,}){1,3}\b/i);
  return m ? m[0].toUpperCase().replace(/[^A-Z0-9]/g, '') : null;
}

// Palabras genéricas que no aportan nada como término de búsqueda dentro
// de una pregunta sobre un material puntual (ej. "¿tienen stock de
// canaletas?" → el término real es "canaletas", no "tienen"/"stock").
const STOPWORDS_BUSQUEDA = new Set([
  'material', 'materiales', 'item', 'items', 'preservacion', 'protocolo',
  'stock', 'tiene', 'tienen', 'hay', 'donde', 'esta', 'estan', 'cual',
  'cuales', 'que', 'del', 'los', 'las', 'una', 'unos', 'unas', 'para',
  'como', 'cuanto', 'cuantos', 'disponible', 'busca', 'buscar',
  'encuentra', 'dime', 'cuentame', 'sobre', 'este', 'esta', 'esto',
  'favor', 'porfavor', 'quiero', 'saber', 'necesito', 'algun', 'alguna',
]);

function palabrasClave(query) {
  return String(query || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !STOPWORDS_BUSQUEDA.has(w));
}

// Detecta si la consulta es una búsqueda de N° de guía y extrae el
// número — separado de responderDeterministico a propósito: el widget
// lo usa para resolver la búsqueda con datos frescos pedidos en el
// momento (ver formatGuiaResultado), no con snapshots que pudieron
// quedar incompletos o desactualizados.
export function parseNumeroGuiaBuscado(query) {
  const q = normalizeSearchText(query);
  if (!q.includes('guia')) return null;
  return (String(query || '').match(/\d{3,}/) || [])[0] || null;
}

// Arma la respuesta de una búsqueda de guía ya resuelta contra datos
// frescos — busca en LOS LUGARES donde puede vivir un N° de guía:
// "Guías a chequear" (el chequeo físico de la guía), la tabla
// Recepciones (cabecera nueva, con código REC-######) y Movimientos
// (tipo Entrada). Este último es imprescindible: la pestaña
// "Recepciones" de la app en realidad lista Movimientos, no la tabla
// `recepciones` — esa tabla es una cabecera más nueva que solo se creó
// para las recepciones hechas por el flujo "Nueva Recepción"/asistente
// IA, así que la mayoría de las recepciones viejas (incluida cualquier
// "MV-####" que se vea en esa pestaña) NUNCA tienen fila ahí. Sin
// revisar movimientos, una guía real e identificable a simple vista en
// la app quedaba invisible para el asistente.
export function formatGuiaResultado(numeroBuscado, { guias = [], recepciones = [], movimientos = [] } = {}) {
  const coincide = (numero) => numero && String(numero).replace(/\D/g, '').includes(numeroBuscado);
  const enChequeo = guias.find((g) => coincide(g.numero_guia) || (g.numerosExtra || []).some((n) => coincide(n.numero_guia)));
  const enRecepcion = recepciones.find((r) => coincide(r.guia));
  const enMovimiento = !enRecepcion && movimientos.find((m) => m.tipo === 'Entrada' && coincide(m.guia));

  if (!enChequeo && !enRecepcion && !enMovimiento) {
    return { text: `No encontré ninguna guía con el N° ${numeroBuscado}, ni en "Guías a chequear" ni en Recepciones.` };
  }

  const partes = [];
  if (enChequeo) {
    const ESTADO_LABEL = { PENDIENTE: 'pendiente de tomar', EN_PROCESO: 'en proceso de chequeo', FINALIZADO: 'chequeo finalizado' };
    partes.push([
      `En "Guías a chequear" — Guía N° ${enChequeo.numero_guia || '—'}`,
      enChequeo.camion ? `Camión ${enChequeo.camion}` : '',
      `Estado: ${ESTADO_LABEL[enChequeo.estado] || enChequeo.estado}`,
      enChequeo.proveedor ? `Proveedor: ${enChequeo.proveedor}` : '',
      enChequeo.tomada_por ? `Tomada por ${enChequeo.tomada_por}` : (enChequeo.subido_por ? `Subida por ${enChequeo.subido_por}, todavía sin tomar` : ''),
    ].filter(Boolean).join(' · ') + '.');
  }
  if (enRecepcion) {
    partes.push([
      `En Recepciones — ${enRecepcion.codigo || '—'}`,
      `Guía ${enRecepcion.guia || '—'}`,
      enRecepcion.proveedor ? `Proveedor: ${enRecepcion.proveedor}` : '',
      enRecepcion.ordenCompra ? `OC ${enRecepcion.ordenCompra}` : '',
      enRecepcion.fecha ? `Fecha: ${formatDisplay(enRecepcion.fecha) || enRecepcion.fecha}` : '',
    ].filter(Boolean).join(' · ') + '.');
  }
  if (enMovimiento) {
    partes.push([
      `En Recepciones — ${enMovimiento.id || '—'}`,
      `Guía ${enMovimiento.guia || '—'}`,
      enMovimiento.ordenCompra ? `OC ${enMovimiento.ordenCompra}` : '',
      enMovimiento.detalle || '',
      enMovimiento.fecha ? `Fecha: ${formatDisplay(enMovimiento.fecha) || enMovimiento.fecha}` : '',
    ].filter(Boolean).join(' · ') + '.');
  }
  return { text: partes.join(' ') };
}

// Enrutador de intenciones determinístico del asistente flotante. Cubre
// los casos de uso pedidos explícitamente tanto de Preservación
// (vencidos, sin evidencia, resumen semanal, proveedor con más vencidos,
// buscar protocolo, resumen de "No cumple") como de Operaciones
// (Materiales/Stock/Recepciones/Despachos: stock bajo, total de
// materiales, buscar un material puntual, movimientos recientes)
// consultando solo los datos ya cargados en memoria (statuses/
// ejecuciones/protocolos/items/movimientos), sin enviar nada a un
// tercero.
//
// Si la consulta no calza con ninguna intención conocida, devuelve `null`
// — el llamador decide si eso significa "IA pendiente de configuración"
// (sin OPENAI_API_KEY) o si reenvía la pregunta al modelo real vía
// `app/api/ia/consulta` (ver `buildResumenContexto` más abajo para lo que
// se manda en ese caso).
export function responderDeterministico(query, { statuses = [], ejecuciones = [], protocolos, items = [], movimientos = [] }) {
  const q = normalizeSearchText(query);

  if (q.includes('vencid')) {
    const vencidos = statuses.filter((s) => s.item?.clasificacionPreservacion === 'REQUIERE' && s.estado === 'Atrasado');
    if (q.includes('proveedor')) {
      const porProveedor = {};
      for (const s of vencidos) {
        const p = s.item?.proveedor || 'Sin proveedor';
        porProveedor[p] = (porProveedor[p] || 0) + 1;
      }
      const ranking = Object.entries(porProveedor).sort((a, b) => b[1] - a[1]);
      if (!ranking.length) return { text: 'No hay materiales vencidos en este momento — ningún proveedor tiene protocolos atrasados.' };
      return {
        text: `El proveedor con más protocolos vencidos es "${ranking[0][0]}" (${ranking[0][1]} material${ranking[0][1] === 1 ? '' : 'es'}).`,
        tabla: ranking.map(([proveedor, cantidad]) => ({ proveedor, cantidad })),
      };
    }
    if (!vencidos.length) return { text: 'No hay materiales con preservación vencida en este momento.' };
    return {
      text: `Hay ${vencidos.length} material(es) con preservación vencida:`,
      items: vencidos.map((s) => ({ item: s.item, detalle: `Última: ${formatDisplay(s.fechaUltimo) || '—'} · Próxima: ${formatDisplay(s.fechaProxima) || '—'}` })),
    };
  }

  // Complemento de "vencidos" — materiales que TODAVÍA no vencieron pero
  // están por hacerlo (estado 'Próximo', ya calculado en computeItemStatus
  // con el mismo margen que se usa en toda la app), para poder
  // anticiparse en vez de solo mirar lo que ya se pasó de fecha.
  if (q.includes('porvencer') || (q.includes('proximo') && q.includes('vencer'))) {
    const proximos = statuses.filter((s) => s.item?.clasificacionPreservacion === 'REQUIERE' && s.estado === 'Próximo');
    if (!proximos.length) return { text: 'No hay materiales próximos a vencer preservación en este momento.' };
    return {
      text: `Hay ${proximos.length} material(es) próximos a vencer preservación:`,
      items: proximos.map((s) => ({ item: s.item, detalle: `Próxima: ${formatDisplay(s.fechaProxima) || '—'}` })),
    };
  }

  if (q.includes('sinevidencia') || (q.includes('evidencia') && (q.includes('no') || q.includes('sin')))) {
    const sinEvidencia = statuses.filter((s) => s.item?.clasificacionPreservacion === 'REQUIERE' && !s.item?.fotoCount);
    if (!sinEvidencia.length) return { text: 'Todos los materiales que requieren preservación tienen evidencia fotográfica registrada.' };
    return {
      text: `Hay ${sinEvidencia.length} material(es) que requieren preservación y no tienen evidencia fotográfica:`,
      items: sinEvidencia.map((s) => ({ item: s.item, detalle: `Estado: ${s.estado}` })),
    };
  }

  if (q.includes('resumen') && (q.includes('semana') || q.includes('semanal'))) {
    const haceSieteDias = new Date();
    haceSieteDias.setDate(haceSieteDias.getDate() - 7);
    const desde = haceSieteDias.toISOString().slice(0, 10);
    const recientes = ejecuciones.filter((e) => e.fecha >= desde);
    const ok = recientes.filter((e) => e.estadoCheck !== 'NO_OK' && e.estadoCheck !== 'NO cumple').length;
    return {
      text: `Esta semana se ejecutaron ${recientes.length} protocolo(s) de preservación (desde ${formatDisplay(desde)}). ${ok} sin observaciones críticas, ${recientes.length - ok} con hallazgos "No cumple".`,
    };
  }

  // Identifica un protocolo puntual aunque el código venga metido dentro
  // de una oración natural, no solo cuando la consulta es el código
  // pelado (ver extractCode más arriba).
  const codigoProtocolo = extractCode(query);
  if (codigoProtocolo && (codigoProtocolo.startsWith('PRE') || q.includes('protocolo'))) {
    const encontrado = (protocolos || []).find((p) => p.numero_protocolo?.toUpperCase().replace(/[^A-Z0-9]/g, '').includes(codigoProtocolo));
    if (!encontrado) return { text: `No encontré ningún protocolo que coincida con "${query}". Prueba con el número exacto, por ejemplo PRE-2026-000015.` };
    return { text: `${encontrado.numero_protocolo} — Estado: ${encontrado.estado} — Material: ${encontrado.codigo_noatum || '—'} (${encontrado.item_code || '—'}).` };
  }
  // Compatibilidad con escribir solo la parte numérica pelada (sin
  // "PRE" ni la palabra "protocolo" alrededor), igual que el material.
  if (!codigoProtocolo && (protocolos || []).length && /^[0-9-]{4,}$/.test(query.trim())) {
    const buscado = query.trim().toUpperCase();
    const encontrado = protocolos.find((p) => p.numero_protocolo?.toUpperCase().includes(buscado));
    if (encontrado) return { text: `${encontrado.numero_protocolo} — Estado: ${encontrado.estado} — Material: ${encontrado.codigo_noatum || '—'} (${encontrado.item_code || '—'}).` };
  }

  if (q.includes('nocumple') || (q.includes('observacion') && q.includes('cumple'))) {
    return { text: 'Para un resumen de observaciones "No cumple" necesito consultar el detalle de actividades de cada protocolo — esta vista todavía no carga esos datos en memoria para evitar consultas pesadas. Abrí un protocolo puntual para ver sus observaciones, o pedile a un Administrador que genere el reporte mensual completo.' };
  }

  // --- Intenciones de Operaciones (Materiales/Stock/Recepciones/Despachos) ---

  // La búsqueda de N° de guía se resuelve en el widget con datos SIEMPRE
  // frescos (ver parseNumeroGuiaBuscado/formatGuiaResultado más abajo),
  // no acá con lo que haya prefetcheado el panel al abrirse: Recepciones
  // puede ser una tabla grande/vieja y ese prefetch en background podía
  // no haber terminado todavía (o quedarse corto por el límite de filas
  // por defecto de la consulta), dando falsos "no encontré nada" aunque
  // la guía sí estuviera cargada — por eso este intent ya NO vive acá.

  if (items.length && (q.includes('stockbajo') || q.includes('stockcritico') || (q.includes('stock') && (q.includes('bajo') || q.includes('critico'))) || q.includes('sinstock')) ) {
    const criticos = items
      .map((item) => {
        const stock = computeStock(item.id, movimientos);
        return { item, stock, estado: computeEstadoStock(stock.actual, stock.entradas) };
      })
      .filter((r) => r.estado === 'Crítico' || r.estado === 'Sin stock');
    if (!criticos.length) return { text: 'No hay materiales con stock bajo o crítico en este momento.' };
    return {
      text: `Hay ${criticos.length} material(es) con stock bajo o sin stock:`,
      items: criticos.slice(0, 15).map((r) => ({ item: r.item, detalle: `${r.estado} · disponible: ${r.stock.actual} ${r.item.unidad || ''}` })),
    };
  }

  if (items.length && (q.includes('cuantosmateriales') || (q.includes('cuant') && q.includes('material')) || q.includes('totaldemateriales'))) {
    return { text: `Hay ${items.length} material(es) registrados en total.` };
  }

  // Consulta por patio/ubicación (ej. "¿qué hay en el patio P2-C?") — se
  // busca el código directo en la pregunta contra las ubicaciones que YA
  // tienen materiales de verdad, en vez de mantener una lista aparte de
  // patios acá (que se desincroniza apenas alguien crea/renombra un
  // patio desde el Mapa de Bodega). El código puede llevar guion
  // ("P2-C") así que se compara contra el texto ORIGINAL, no contra `q`
  // (que ya le sacó los guiones/espacios).
  if (items.length && (q.includes('patio') || q.includes('ubicacion'))) {
    const ubicacionesUsadas = [...new Set(items.map((it) => it.ubicacion).filter(Boolean))];
    const queryUpper = query.toUpperCase();
    const ubicacionBuscada = ubicacionesUsadas.find((u) => queryUpper.includes(u.toUpperCase()));
    if (ubicacionBuscada) {
      const enUbicacion = items.filter((it) => it.ubicacion === ubicacionBuscada);
      if (!enUbicacion.length) return { text: `No hay materiales registrados en "${ubicacionBuscada}" en este momento.` };
      return {
        text: `Hay ${enUbicacion.length} material(es) en "${ubicacionBuscada}":`,
        items: enUbicacion.slice(0, 15).map((it) => ({ item: it, detalle: detalleMaterial(it, movimientos, statuses, { corto: true }) })),
      };
    }
  }

  if (movimientos.length && (q.includes('ultimosmovimientos') || (q.includes('ultimo') && q.includes('movimiento')) || (q.includes('movimiento') && q.includes('recient'))) ) {
    const recientes = [...movimientos].sort((a, b) => (b.fechaHora || '').localeCompare(a.fechaHora || '')).slice(0, 8);
    return {
      text: `Últimos ${recientes.length} movimiento(s) registrados:`,
      tabla: recientes.map((m) => ({ proveedor: `${m.tipo} · ${formatDisplay(m.fecha) || m.fecha}`, cantidad: `${m.cantidad} (usuario: ${m.usuario || '—'})` })),
    };
  }

  // Ranking de materiales más despachados por CANTIDAD total (no
  // cantidad de movimientos) — responde "¿qué se despacha más?" con la
  // magnitud real, un material que sale 1 unidad por vez pero muy
  // seguido no debería ganarle a uno que sale 500 unidades de una.
  if (movimientos.length && ((q.includes('mas') && q.includes('despach')) || (q.includes('mas') && q.includes('movid')) || q.includes('masdespachado'))) {
    const salidasPorItem = {};
    for (const m of movimientos) {
      if (m.tipo !== 'Salida') continue;
      salidasPorItem[m.itemId] = (salidasPorItem[m.itemId] || 0) + Number(m.cantidad || 0);
    }
    const ranking = Object.entries(salidasPorItem).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!ranking.length) return { text: 'Todavía no hay despachos registrados.' };
    return {
      text: 'Los materiales más despachados son:',
      tabla: ranking.map(([itemId, cant]) => {
        const it = items.find((i) => i.id === itemId);
        return { proveedor: it ? `${displayNoatumCode(it)} — ${it.descripcion || '—'}` : itemId, cantidad: `${cant} ${it?.unidad || ''} despachado(s)` };
      }),
    };
  }

  if (movimientos.length && (q.includes('recepcioneshoy') || q.includes('despachoshoy') || ((q.includes('recepcion') || q.includes('despacho')) && q.includes('hoy')))) {
    const hoy = new Date().toISOString().slice(0, 10);
    const deHoy = movimientos.filter((m) => m.fecha === hoy);
    const entradas = deHoy.filter((m) => m.tipo === 'Entrada').length;
    const salidas = deHoy.filter((m) => m.tipo === 'Salida').length;
    return { text: `Hoy se registraron ${entradas} recepción(es) y ${salidas} despacho(s).` };
  }

  // Mismo resumen que "hoy" pero para "esta semana"/"este mes" — antes
  // solo existía el rango de un día, así que "resume los despachos de
  // esta semana" caía directo al modelo de IA en vez de responderse al
  // instante con datos ya cargados.
  if (movimientos.length && (q.includes('semana') || q.includes('mes')) && (q.includes('despach') || q.includes('recepcion') || q.includes('movimiento'))) {
    const dias = q.includes('mes') ? 30 : 7;
    const desde = new Date();
    desde.setDate(desde.getDate() - dias);
    const desdeStr = desde.toISOString().slice(0, 10);
    const enRango = movimientos.filter((m) => m.fecha >= desdeStr);
    const entradas = enRango.filter((m) => m.tipo === 'Entrada').length;
    const salidas = enRango.filter((m) => m.tipo === 'Salida').length;
    return { text: `En los últimos ${dias} días se registraron ${entradas} recepción(es) y ${salidas} despacho(s).` };
  }

  // Identifica un material puntual por código, aunque venga metido dentro
  // de una oración natural ("dime del material NTM-000123") y no solo
  // cuando la consulta es el código pelado.
  if (items.length) {
    const codigoMaterial = extractCode(query);
    const pareceMaterial = codigoMaterial && (codigoMaterial.startsWith('NTM') || q.includes('material') || q.includes('item') || q.includes('codigo') || q.includes('tag'));
    if (pareceMaterial) {
      const encontrado = items.find((it) => {
        const ntm = displayNoatumCode(it)?.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const ic = it.itemCode?.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const tg = it.tag?.toUpperCase().replace(/[^A-Z0-9]/g, '');
        return (ntm && ntm.includes(codigoMaterial)) || (ic && ic === codigoMaterial) || (tg && tg === codigoMaterial);
      });
      if (!encontrado) return { text: `No encontré ningún material que coincida con "${query}".` };
      return { text: detalleMaterial(encontrado, movimientos, statuses) };
    }
    // Sin código: consulta puntual de todos modos si el ÚNICO contenido
    // de la pregunta es algo con pinta de código (compatibilidad con
    // escribir el código pelado, sin ninguna palabra alrededor).
    if (/^(ntm-|ntm)?[0-9]{4,}$/i.test(query.trim().replace(/\s+/g, ''))) {
      const buscado = query.trim().toUpperCase().replace(/\s+/g, '');
      const encontrado = items.find((it) => displayNoatumCode(it)?.toUpperCase().replace(/\s+/g, '').includes(buscado) || it.itemCode?.toUpperCase() === buscado || it.tag?.toUpperCase() === buscado);
      if (!encontrado) return { text: `No encontré ningún material que coincida con "${query}".` };
      return { text: detalleMaterial(encontrado, movimientos, statuses) };
    }
  }

  // Último recurso: buscar por nombre/descripción (ej. "¿tienen stock de
  // canaletas?", "dónde están los pernos 3/4") en vez de exigir un
  // código — así identifica un material aunque no le den ningún dato
  // técnico, sin devolver listas enormes cuando el término es ambiguo.
  if (items.length) {
    const terminos = palabrasClave(query);
    if (terminos.length) {
      const coincidencias = items.filter((it) => {
        const desc = normalizeSearchText(it.descripcion || '');
        return terminos.some((t) => desc.includes(t));
      });
      if (coincidencias.length >= 1 && coincidencias.length <= 6) {
        return {
          text: coincidencias.length === 1 ? 'Encontré este material:' : `Encontré ${coincidencias.length} materiales que coinciden:`,
          items: coincidencias.map((it) => ({ item: it, detalle: detalleMaterial(it, movimientos, statuses, { corto: true }) })),
        };
      }
    }
  }

  return null;
}

// Línea de detalle de un material — incluye su estado de preservación
// (si corresponde) para que el asistente pueda "identificarlo" también
// desde el lado de Preservación, no solo con datos de stock.
function detalleMaterial(item, movimientos, statuses = [], { corto = false } = {}) {
  const stock = computeStock(item.id, movimientos);
  const status = (statuses || []).find((s) => s.item?.id === item.id);
  const preservacion = status ? ` · Preservación: ${status.estado}` : '';
  if (corto) return `Disponible: ${stock.actual} ${item.unidad || ''} · Ubicación: ${item.ubicacion || '—'}${preservacion}`;
  return `${displayNoatumCode(item)} — ${item.descripcion || '—'} · Disponible: ${stock.actual} ${item.unidad || ''} · Ubicación: ${item.ubicacion || '—'}${preservacion}.`;
}

// Resumen acotado (conteos/agregados, nunca filas crudas de materiales)
// que se envía al modelo real cuando el enrutador determinístico no
// reconoce la consulta — minimiza qué datos viajan a un proveedor
// externo. Incluye Preservación (statuses/ejecuciones) y, cuando están
// disponibles, Materiales/Stock/Movimientos (items/movimientos) para que
// la IA pueda orientar con cifras reales fuera del Centro de
// Preservación también.
export function buildResumenContexto({ statuses = [], ejecuciones = [], items = [], movimientos = [], guias = [], recepciones = [], ranking = null, vista = null, ruta = null }) {
  const requieren = statuses.filter((s) => s.item?.clasificacionPreservacion === 'REQUIERE');
  const vencidos = requieren.filter((s) => s.estado === 'Atrasado').length;
  const proximos = requieren.filter((s) => s.estado === 'Próximo').length;
  const sinEvidencia = requieren.filter((s) => !s.item?.fotoCount).length;
  const porProveedor = {};
  for (const s of requieren) {
    const p = s.item?.proveedor || 'Sin proveedor';
    porProveedor[p] = (porProveedor[p] || 0) + 1;
  }
  const topProveedores = Object.entries(porProveedor).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const lineas = [
    vista ? `Pantalla actual del usuario: ${vista}.` : '',
    ruta ? `Ruta actual: ${ruta}.` : '',
    `Materiales que requieren preservación: ${requieren.length}.`,
    `Vencidos: ${vencidos}. Próximos a vencer: ${proximos}. Sin evidencia fotográfica: ${sinEvidencia}.`,
    `Protocolos ejecutados en total: ${ejecuciones.length}.`,
    topProveedores.length ? `Top proveedores por cantidad de materiales: ${topProveedores.map(([p, n]) => `${p} (${n})`).join(', ')}.` : '',
  ];

  if (items.length) {
    let criticos = 0, sinStock = 0;
    for (const item of items) {
      const stock = computeStock(item.id, movimientos);
      const estado = computeEstadoStock(stock.actual, stock.entradas);
      if (estado === 'Crítico') criticos++;
      else if (estado === 'Sin stock') sinStock++;
    }
    lineas.push(`Materiales registrados en total: ${items.length}. Con stock crítico: ${criticos}. Sin stock: ${sinStock}.`);
  }

  if (movimientos.length) {
    const haceSieteDias = new Date();
    haceSieteDias.setDate(haceSieteDias.getDate() - 7);
    const desde = haceSieteDias.toISOString().slice(0, 10);
    const recientes = movimientos.filter((m) => m.fecha >= desde);
    const entradas = recientes.filter((m) => m.tipo === 'Entrada').length;
    const salidas = recientes.filter((m) => m.tipo === 'Salida').length;
    lineas.push(`Movimientos totales: ${movimientos.length}. En los últimos 7 días: ${entradas} recepción(es), ${salidas} despacho(s).`);
  }

  if (guias.length) {
    const pendientes = guias.filter((g) => g.estado === 'PENDIENTE').length;
    const enProceso = guias.filter((g) => g.estado === 'EN_PROCESO').length;
    const finalizadas = guias.filter((g) => g.estado === 'FINALIZADO').length;
    lineas.push(`Guías a chequear: ${pendientes} pendiente(s), ${enProceso} en proceso, ${finalizadas} finalizada(s) en total.`);
  }

  if (recepciones.length) {
    lineas.push(`Recepciones registradas en total: ${recepciones.length}.`);
  }

  // Mismo criterio que el resto: solo agrega la línea si el llamador
  // consiguió traer el dato (best-effort, ver AIAssistantWidget.jsx —
  // Preservación no tiene acceso al reporte, así que para ese rol
  // `ranking` llega null y esto simplemente no suma nada).
  if (ranking?.porTurno) {
    const a = ranking.porTurno.A?.puntos ?? 0;
    const b = ranking.porTurno.B?.puntos ?? 0;
    lineas.push(`Avance por turno (últimos ${ranking.period === 'mes' ? '30' : ranking.period === 'dia' ? '1' : '7'} días): Turno A ${a} punto(s), Turno B ${b} punto(s).`);
  }

  return lineas.filter(Boolean).join('\n');
}

export const EJEMPLOS_CONSULTA = [
  'Muéstrame preservaciones vencidas',
  '¿Qué materiales están próximos a vencer?',
  '¿Qué materiales no tienen evidencia?',
  'Resume los protocolos de esta semana',
  '¿Qué proveedor tiene más protocolos vencidos?',
];
