import * as XLSX from 'xlsx';
import { encontrarColumna, normalizarNumeroComaDecimal } from './excelHeaders';

// Migración masiva desde una planilla de bodega "legada" (tipo la que
// venían usando antes de esta app: hojas Entrada/Salida/ControlStock,
// con protocolo/fecha/proveedor/OC reales por fila) — a diferencia de
// "Importar Excel" en Recepciones/Despachos (pensado para UNA recepción
// o UNA tanda de despachos), esto reconstruye AÑOS de movimientos reales
// como recepciones y despachos de verdad, cada uno con su fecha
// original, para que Historial/Auditoría/Dashboard reflejen el año
// completo, no solo desde el día en que se migró.
//
// El header de este tipo de planilla casi nunca está en la fila 1 (acá
// está en la 5: hay un título y filas en blanco arriba) — a diferencia
// de los otros parsers de este directorio, acá se BUSCA la fila de
// encabezados en vez de asumir que es la primera.
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
const MAX_HEADER_SCAN_ROWS = 30;

function normalizarFecha(valor) {
  // "3/2/26" (M/D/YY, como lo escribe Excel en español/US al tipear
  // fechas cortas) -> "2026-03-02". Si ya viene en formato ISO o no se
  // reconoce el patrón, se deja tal cual (mejor pasarlo tal cual a
  // revisión manual que inventar una fecha).
  const v = String(valor ?? '').trim();
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return v;
  const [, mm, dd, yy] = m;
  const year = yy.length === 2 ? `20${yy}` : yy;
  return `${year}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
}

// "145 PC" -> { cantidad: '145', unidad: 'PC' }. "10" (sin unidad) ->
// { cantidad: '10', unidad: '' }.
function separarCantidadUnidad(valor) {
  const v = String(valor ?? '').trim();
  const m = v.match(/^([\d.,]+)\s*([A-Za-zÁÉÍÓÚáéíóú.]*)$/);
  if (!m) return { cantidad: normalizarNumeroComaDecimal(v), unidad: '' };
  return { cantidad: normalizarNumeroComaDecimal(m[1]), unidad: (m[2] || '').trim().toUpperCase() };
}

// Encuentra la fila de encabezados buscando, entre las primeras
// MAX_HEADER_SCAN_ROWS filas, la primera que matchee al menos 2 de las
// columnas requeridas — evita asumir una posición fija, distintas
// planillas (o distintas hojas de la MISMA planilla) traen distinto
// número de filas de título arriba del header real.
function encontrarFilaHeader(rows, columnasRequeridas) {
  for (let i = 0; i < Math.min(rows.length, MAX_HEADER_SCAN_ROWS); i++) {
    const fila = rows[i].map((h) => String(h ?? '').trim());
    const matches = columnasRequeridas.filter((col) => encontrarColumna(fila, col.label, col.sinonimos) !== -1);
    if (matches.length >= 2) return i;
  }
  return -1;
}

const ENTRADA_COLUMNS = [
  { key: 'protocolo', label: 'Protocolo', sinonimos: [] },
  { key: 'fecha', label: 'Fecha Recepción', sinonimos: ['fecha recepcion', 'fecha entrada', 'fecha'] },
  { key: 'ordenCompra', label: 'O/C', sinonimos: ['orden de compra', 'oc'] },
  { key: 'proveedor', label: 'Proveedor', sinonimos: [] },
  { key: 'guia', label: 'GD', sinonimos: ['guia', 'guia de despacho', 'gd numero'] },
  { key: 'itemCode', label: 'Item Code', sinonimos: ['codigo item', 'sku', 'codigo'] },
  { key: 'descripcion', label: 'Material', sinonimos: ['descripcion', 'producto', 'detalle', 'item'] },
  { key: 'cantidad', label: 'Cantidad Recepcionada', sinonimos: ['cantidad', 'qty'] },
  { key: 'ubicacion', label: 'Ubicación de Recepción', sinonimos: ['ubicacion', 'location'] },
  { key: 'recibidoPor', label: 'Recibido Por', sinonimos: ['recibido'] },
  { key: 'chequeadoPor', label: 'Chequeado Por', sinonimos: ['chequeado'] },
  { key: 'observaciones', label: 'Comentarios de Recepción', sinonimos: ['comentarios', 'observaciones', 'notas'] },
];

const SALIDA_COLUMNS = [
  { key: 'fecha', label: 'Fecha de Entrega', sinonimos: ['fecha despacho', 'fecha salida', 'fecha'] },
  { key: 'itemCode', label: 'Item Code', sinonimos: ['codigo item', 'sku', 'codigo'] },
  { key: 'descripcion', label: 'Descripcion', sinonimos: ['producto', 'detalle', 'material'] },
  { key: 'cantidad', label: 'Cantidad Despachada', sinonimos: ['cantidad', 'qty'] },
  { key: 'pickingTicket', label: 'PT Number', sinonimos: ['picking ticket', 'pt', 'picking'] },
  { key: 'fmr', label: 'FRM', sinonimos: ['fmr'] },
  { key: 'ubicacion', label: 'Ubicación', sinonimos: ['location'] },
  { key: 'retiradoPor', label: 'Retirado Por', sinonimos: ['responsable', 'retirado'] },
];

const CONTROL_STOCK_COLUMNS = [
  { key: 'itemCode', label: 'Item Code', sinonimos: ['codigo item', 'sku', 'codigo'] },
  { key: 'descripcion', label: 'Descripcion', sinonimos: ['producto', 'detalle', 'material'] },
  { key: 'stockActual', label: 'Stock Actual', sinonimos: ['stock', 'stock final'] },
];

function parseHoja(rows, columnas) {
  const headerIdx = encontrarFilaHeader(rows, columnas);
  if (headerIdx === -1) return { filas: [], headerEncontrado: false };

  const headerRow = rows[headerIdx].map((h) => String(h ?? '').trim());
  const idxByKey = {};
  for (const col of columnas) {
    const idx = encontrarColumna(headerRow, col.label, col.sinonimos);
    if (idx !== -1) idxByKey[col.key] = idx;
  }

  const filas = rows.slice(headerIdx + 1)
    .filter((r) => r.some((v) => String(v ?? '').trim() !== ''))
    .map((r) => {
      const fila = {};
      for (const [key, idx] of Object.entries(idxByKey)) {
        fila[key] = String(r[idx] ?? '').trim();
      }
      return fila;
    });

  return { filas, headerEncontrado: true };
}

export async function parseBodegaLegadaXlsx(file) {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('El archivo es demasiado grande (máximo 15MB).');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  const leerHoja = (nombresPosibles, columnas) => {
    const nombreReal = wb.SheetNames.find((n) => nombresPosibles.some((p) => n.toLowerCase().trim() === p));
    if (!nombreReal) return { filas: [], headerEncontrado: false, hojaEncontrada: false };
    const ws = wb.Sheets[nombreReal];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
    return { ...parseHoja(rows, columnas), hojaEncontrada: true };
  };

  const entradaRaw = leerHoja(['entrada', 'entradas', 'recepciones'], ENTRADA_COLUMNS);
  const salidaRaw = leerHoja(['salida', 'salidas', 'despachos'], SALIDA_COLUMNS);
  const controlStockRaw = leerHoja(['controlstock', 'control stock', 'stock'], CONTROL_STOCK_COLUMNS);

  const entradasSinFiltrar = entradaRaw.filas
    .map((f) => ({
      ...f,
      fecha: normalizarFecha(f.fecha),
      ...(() => {
        const { cantidad, unidad } = separarCantidadUnidad(f.cantidad);
        return { cantidad, unidad };
      })(),
    }))
    .filter((f) => f.descripcion && f.cantidad);

  const salidasSinFiltrar = salidaRaw.filas
    .map((f, idx) => ({
      ...f,
      // Id estable (no cambia si se vuelve a parsear el MISMO archivo):
      // se usa para detectar si esta fila puntual ya se migró antes, sin
      // depender del orden en que el cliente arme los lotes — ver
      // app/api/migracion/bodega/salida/route.js.
      filaId: `S-${idx}`,
      fecha: normalizarFecha(f.fecha),
      ...(() => {
        const { cantidad, unidad } = separarCantidadUnidad(f.cantidad);
        return { cantidad, unidad };
      })(),
    }))
    .filter((f) => (f.descripcion || f.itemCode) && f.cantidad);

  // La bodega maneja varios proyectos a la vez (calderas, eléctrico,
  // leach pad...) en la misma planilla — se pidió cargar SOLO el
  // proyecto Leach Pad, no todo el historial. El Excel no tiene una
  // columna de "proyecto" separada: la única marca real es la palabra
  // LEACHPAD dentro de "Comentarios de Recepción" (columna que solo
  // existe en la hoja Entrada). Se filtra por LÍNEA, no por protocolo
  // completo — un protocolo con 5 líneas donde solo 2 dicen LEACHPAD
  // migra esas 2 nomás, no las 5 ni ninguna.
  //
  // La hoja Salida no tiene su propia columna de comentario para poder
  // marcarla igual — se filtra por Item Code: un despacho se considera
  // "de leach pad" si su Item Code es uno de los que SÍ tuvo una entrada
  // marcada LEACHPAD. Esto puede dejar afuera despachos de un Item Code
  // que en la planilla real solo aparece en Salida (nunca tuvo su propia
  // fila de Entrada en este archivo) aunque sea material de leach pad —
  // no hay forma de saberlo sin ese dato, así que se prefiere migrar de
  // menos y no de más.
  const esLeachPad = (obs) => /leachpad|leach\s*pad/i.test(String(obs || ''));
  const entradas = entradasSinFiltrar.filter((f) => esLeachPad(f.observaciones));
  const itemCodesLeachPad = new Set(entradas.map((f) => normalizarCodigo(f.itemCode)).filter(Boolean));
  const salidas = salidasSinFiltrar.filter((f) => itemCodesLeachPad.has(normalizarCodigo(f.itemCode)));

  const controlStock = controlStockRaw.filas.filter((f) => f.descripcion || f.itemCode);

  return {
    entradas,
    salidas,
    controlStock,
    diagnostico: {
      entradaHojaEncontrada: entradaRaw.hojaEncontrada,
      entradaHeaderEncontrado: entradaRaw.headerEncontrado,
      salidaHojaEncontrada: salidaRaw.hojaEncontrada,
      salidaHeaderEncontrado: salidaRaw.headerEncontrado,
      controlStockHojaEncontrada: controlStockRaw.hojaEncontrada,
      controlStockHeaderEncontrado: controlStockRaw.headerEncontrado,
      // Cuánto quedó afuera por no ser de Leach Pad — para que el dry-run
      // pueda mostrar "de 6472 líneas en el archivo, se van a migrar
      // X por ser de Leach Pad" en vez de un número que parece salido
      // de la nada comparado con lo que el usuario ve al abrir el Excel.
      entradaLineasTotalesEnArchivo: entradasSinFiltrar.length,
      salidaLineasTotalesEnArchivo: salidasSinFiltrar.length,
    },
  };
}

const FALLBACK_PROVEEDOR = 'SIN PROVEEDOR';
const FALLBACK_UBICACION = 'SIN UBICAR';
const FALLBACK_CUSTODIA = 'BODEGA (MIGRADO)';
const FALLBACK_UNIDAD = 'UN';
const FALLBACK_RECIBIDO_POR = 'Migración de datos';

export function normalizarCodigo(v) {
  return String(v || '').trim().toUpperCase().replace(/\s+/g, '');
}

// Agrupa filas de Entrada por PROTOCOLO — en la planilla real, varias
// líneas de material comparten el mismo protocolo cuando llegaron en la
// misma recepción física (mismo camión/guía/proveedor). Sin protocolo,
// la fila queda como grupo propio (agrupar a ciegas por fecha podría
// mezclar entregas distintas del mismo día). clientRequestId es
// determinístico (no random): si la migración se corta a mitad de
// camino y se vuelve a correr con el mismo archivo, crear_recepcion
// reconoce los grupos ya creados por este mismo id y no los duplica
// (ver 2026_recepciones_crear_recepcion_consolidado.sql).
export function agruparEntradasPorProtocolo(entradas) {
  const grupos = new Map();
  let sinProtocoloIdx = 0;
  for (const fila of entradas) {
    const clave = fila.protocolo && fila.protocolo.trim() ? `P${fila.protocolo.trim()}` : `S${sinProtocoloIdx++}`;
    if (!grupos.has(clave)) grupos.set(clave, { clave, filas: [] });
    grupos.get(clave).filas.push(fila);
  }
  return Array.from(grupos.values()).map(({ clave, filas }) => {
    const primera = filas[0];
    return {
      clientRequestId: `migracion-bodega-hr-entrada-${clave}`,
      fecha: primera.fecha,
      ordenCompra: primera.ordenCompra || '',
      proveedor: primera.proveedor || FALLBACK_PROVEEDOR,
      guia: primera.guia || `S-${clave}`,
      recibidoPor: primera.recibidoPor || FALLBACK_RECIBIDO_POR,
      // Comentario general de la recepción (cabecera) — el comentario
      // PROPIO de cada línea va en su respectiva línea, ver más abajo.
      observaciones: `Migrado desde planilla legada (protocolo ${clave.replace(/^P/, '') || '—'}).`,
      lineas: filas.map((f) => ({
        descripcion: f.descripcion,
        itemCode: f.itemCode || '',
        cantidad: f.cantidad,
        unidad: f.unidad || FALLBACK_UNIDAD,
        ubicacion: f.ubicacion || FALLBACK_UBICACION,
        custodia: FALLBACK_CUSTODIA,
        proveedor: f.proveedor || primera.proveedor || FALLBACK_PROVEEDOR,
        tipoControl: 'cantidad',
        // El comentario es POR FILA (cada línea del protocolo puede traer
        // el suyo propio) — antes solo se guardaba el de la primera fila
        // del grupo, a nivel de la recepción entera, y el resto se
        // perdía.
        observaciones: [f.chequeadoPor && `Chequeado por: ${f.chequeadoPor}`, f.observaciones].filter(Boolean).join(' — '),
      })),
    };
  });
}

// Simula la migración COMPLETA sin tocar la base — arma, por Item Code,
// los "lotes" que se crearían en la fase Entrada (uno por línea, en
// orden de fecha) y asigna cada Salida al lote más antiguo con stock
// disponible (FIFO), igual criterio que usa después el commit real
// (app/api/migracion/bodega/salida/route.js) pero acá contra los datos
// del archivo, no contra la base — sirve para ver de antemano cuántos
// despachos no se van a poder crear por falta de stock migrado, y qué
// materiales no reconcilian contra ControlStock, antes de escribir nada.
export function simularMigracion({ entradas, salidas, controlStock }) {
  const lotesPorCodigo = new Map();
  for (const e of entradas) {
    const codigo = normalizarCodigo(e.itemCode);
    if (!codigo) continue; // sin item code no participa del FIFO — la entrada igual se migra, solo no queda vinculable a una salida futura
    if (!lotesPorCodigo.has(codigo)) lotesPorCodigo.set(codigo, []);
    lotesPorCodigo.get(codigo).push({ fecha: e.fecha, restante: Number(e.cantidad) || 0 });
  }
  for (const lotes of lotesPorCodigo.values()) lotes.sort((a, b) => a.fecha.localeCompare(b.fecha));

  // Ya NO se descarta ningún despacho: se cubre con lo que haya (FIFO)
  // y lo que falte se le carga igual al último lote usado (o a un
  // ítem placeholder si el código nunca tuvo entrada) — mismo criterio
  // que el commit real (app/api/migracion/bodega/salida/route.js). Acá
  // solo se cuenta cuántos van a terminar en negativo y cuántos
  // placeholders haría falta crear, para que se vea de antemano.
  const salidasOrdenadas = [...salidas].sort((a, b) => a.fecha.localeCompare(b.fecha));
  let despachosCompletos = 0;
  const despachosConDescuadre = [];
  let placeholdersNecesarios = 0;
  const codigosSinEntrada = new Set();
  for (const s of salidasOrdenadas) {
    const codigo = normalizarCodigo(s.itemCode);
    let pendiente = Number(s.cantidad) || 0;
    const lotes = codigo ? (lotesPorCodigo.get(codigo) || []) : [];
    let cubierto = 0;
    for (const lote of lotes) {
      if (pendiente <= 0) break;
      if (lote.restante <= 0) continue;
      const usar = Math.min(lote.restante, pendiente);
      lote.restante -= usar;
      pendiente -= usar;
      cubierto += usar;
    }
    if (pendiente > 0) {
      if (lotes.length) {
        lotes[lotes.length - 1].restante -= pendiente; // se descuenta igual, queda negativo
      } else {
        if (!codigosSinEntrada.has(codigo)) { codigosSinEntrada.add(codigo); placeholdersNecesarios++; }
      }
      despachosConDescuadre.push({ ...s, cantidadSolicitada: Number(s.cantidad) || 0, cantidadCubierta: cubierto, faltante: pendiente });
    } else {
      despachosCompletos++;
    }
  }

  const stockDeclarado = new Map(controlStock.map((r) => [normalizarCodigo(r.itemCode), Number(r.stockActual) || 0]));
  const mismatches = [];
  for (const [codigo, lotes] of lotesPorCodigo.entries()) {
    const stockProyectado = lotes.reduce((sum, l) => sum + l.restante, 0);
    const declarado = stockDeclarado.get(codigo);
    if (declarado === undefined) continue;
    if (Math.abs(stockProyectado - declarado) > 0.01) {
      mismatches.push({ itemCode: codigo, stockProyectado, stockDeclarado: declarado });
    }
  }

  const grupos = agruparEntradasPorProtocolo(entradas);

  return {
    totalRecepciones: grupos.length,
    totalLineasEntrada: entradas.length,
    totalDespachos: salidas.length,
    totalDespachosCompletos: despachosCompletos,
    totalDespachosConDescuadre: despachosConDescuadre.length,
    despachosConDescuadre,
    totalPlaceholdersNecesarios: placeholdersNecesarios,
    totalMismatches: mismatches.length,
    mismatches,
    itemCodesUnicos: lotesPorCodigo.size,
  };
}
