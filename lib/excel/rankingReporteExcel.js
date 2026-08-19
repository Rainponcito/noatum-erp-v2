import ExcelJS from 'exceljs';
import path from 'node:path';
import fs from 'node:fs';
import { roleLabel } from '@/lib/permissions';
import { TURNO_INTEGRANTES } from '@/lib/turnosIntegrantes';

// Construye el reporte Excel de "Histórico de Turnos" — función PURA (no
// toca Supabase ni sesión, solo recibe datos ya calculados) para que se
// pueda probar con datos de prueba sin depender de una base real, y para
// que app/api/actividad/ranking/export/route.js se quede solo con
// auth + traer datos + responder el archivo.
//
// Logo de Noatum, colores de marca y "gráficos" con las barras de datos
// nativas de Excel (conditional formatting tipo dataBar — ExcelJS no
// soporta gráficos de Excel de verdad; esto es lo más cercano que se ve
// realmente como un gráfico dentro del archivo, sin depender de
// renderizar una imagen aparte).
const PERIOD_LABELS = { dia: 'Hoy', semana: 'Última semana', mes: 'Último mes', historico: 'Desde marzo 2026' };

const COLOR_NOATUM_BLUE = 'FF2A78D6';
const COLOR_TURNO_A = 'FFF59E0B'; // amber, mismo que TURNOS.A.color en RankingView
const COLOR_TURNO_B = 'FF6366F1'; // indigo, mismo que TURNOS.B.color
const COLOR_HEADER_TEXT = 'FFFFFFFF';
const COLOR_SECTION_BG = 'FFEFF3F8';
const COLOR_ZEBRA = 'FFF8FAFC';
const COLOR_BORDER = 'FFD8E0EA';
const COLOR_TEXT = 'FF1E293B';
const COLOR_MUTED = 'FF64748B';

const THIN_BORDER = { style: 'thin', color: { argb: COLOR_BORDER } };
const ALL_BORDERS = { top: THIN_BORDER, left: THIN_BORDER, bottom: THIN_BORDER, right: THIN_BORDER };

function tituloPeriodo(period) {
  return PERIOD_LABELS[period] || period;
}

// Fila de sección: banda de color con el título, ocupa hasta la columna
// `hastaCol` (letra) para que se vea como un separador ancho entre
// bloques del reporte.
function filaSeccion(ws, rowIndex, hastaCol, texto) {
  ws.mergeCells(`A${rowIndex}:${hastaCol}${rowIndex}`);
  const cell = ws.getCell(`A${rowIndex}`);
  cell.value = texto;
  cell.font = { bold: true, size: 11, color: { argb: COLOR_NOATUM_BLUE } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_SECTION_BG } };
  cell.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(rowIndex).height = 22;
}

// Encabezado de tabla (fondo azul Noatum, texto blanco).
function filaEncabezado(ws, rowIndex, valores) {
  const row = ws.getRow(rowIndex);
  valores.forEach((v, i) => {
    const cell = row.getCell(i + 1);
    cell.value = v;
    cell.font = { bold: true, color: { argb: COLOR_HEADER_TEXT }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NOATUM_BLUE } };
    cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center' };
    cell.border = ALL_BORDERS;
  });
  row.height = 20;
  row.commit();
}

// Fila de datos con cebra (blanco/gris clarito) y bordes finos.
function filaDatos(ws, rowIndex, valores, { zebra = false, bold = false } = {}) {
  const row = ws.getRow(rowIndex);
  valores.forEach((v, i) => {
    const cell = row.getCell(i + 1);
    cell.value = v;
    cell.font = { size: 10, color: { argb: COLOR_TEXT }, bold };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebra ? COLOR_ZEBRA : 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center' };
    cell.border = ALL_BORDERS;
  });
  row.commit();
}

// Barra de datos nativa de Excel sobre un rango de una sola columna — el
// "gráfico" pedido: crece proporcional al valor de cada celda, coloreado
// según el turno.
function dataBar(ws, ref, argbColor) {
  ws.addConditionalFormatting({
    ref,
    rules: [{ type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: argbColor }, priority: 1 }],
  });
}

function statsRowValues(stats) {
  return [
    stats.puntos ?? 0,
    stats.recepciones ?? 0,
    stats.despachos ?? 0,
    stats.chequeos ?? 0,
    stats.materialesMovidos ?? 0,
    stats.protocolos ?? 0,
    stats.cargaCamion ?? 0,
    stats.descargaCamion ?? 0,
    Math.round(stats.cantidadRecibida ?? 0),
    Math.round(stats.cantidadDespachada ?? 0),
    Math.round(stats.cantidadChequeada ?? 0),
  ];
}

const METRICAS_LABELS = [
  'Puntos', 'Recepciones (guías)', 'Despachos (guías)', 'Chequeos (guías)', 'Materiales movidos',
  'Protocolos', 'Carga camión', 'Descarga camión', 'Recibido (unid.)', 'Despachado (unid.)', 'Chequeado (unid.)',
];

function estadoTexto(estado) {
  if (!estado) return '—';
  return estado.enTurno ? `En turno · día ${estado.dia} de ${estado.deDias}` : `Descansando · vuelve en ${estado.diasParaVolver} días`;
}

// Mismo criterio que sumaHistoricoTurno en RankingView.jsx: solo
// conteos por guía (recepciones/chequeos/despachos), las cantidades en
// unidades y el resto de tipos de evento no existen en ese seguimiento.
function sumaHistorico(historico, letra) {
  const acc = { recepciones: 0, despachos: 0, materialesMovidos: 0, protocolos: 0, chequeos: 0, cargaCamion: 0, descargaCamion: 0, cantidadRecibida: 0, cantidadDespachada: 0, cantidadChequeada: 0 };
  for (const m of historico || []) {
    const s = m[letra];
    if (!s) continue;
    acc.recepciones += s.recepciones || 0;
    acc.chequeos += s.chequeos || 0;
    acc.despachos += s.despachos || 0;
  }
  acc.puntos = acc.recepciones + acc.chequeos + acc.despachos;
  return acc;
}

// `ranking` = lo que devuelve computeRanking() (app/api/actividad/ranking/route.js).
// `historico` = lo que devuelve getHistoricoMensual(), solo si period === 'historico'.
// `generadoPor` = { name, username } de quien exporta, para el pie del reporte.
export async function buildRankingWorkbook({ period, ranking, historico, generadoPor, hoyChile }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Noatum ERP';
  workbook.created = new Date();
  const ws = workbook.addWorksheet('Histórico de Turnos', {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1 },
    views: [{ showGridLines: false }],
  });

  // Columnas base del reporte (secciones más anchas, como el ranking
  // por persona, usan más celdas por fila pero mismo ancho de columna).
  ws.columns = [
    { key: 'c1', width: 30 },
    { key: 'c2', width: 16 },
    { key: 'c3', width: 16 },
    { key: 'c4', width: 14 },
    { key: 'c5', width: 14 },
    { key: 'c6', width: 14 },
    { key: 'c7', width: 14 },
    { key: 'c8', width: 14 },
  ];

  let r = 1;

  // ---- Encabezado con logo ----
  const logoPath = path.join(process.cwd(), 'public', 'logo.png');
  if (fs.existsSync(logoPath)) {
    const imageId = workbook.addImage({ buffer: fs.readFileSync(logoPath), extension: 'png' });
    ws.addImage(imageId, { tl: { col: 0, row: 0.15 }, ext: { width: 190, height: 46 } });
  }
  ws.mergeCells('D1:H1');
  const tituloCell = ws.getCell('D1');
  tituloCell.value = 'Histórico de Turnos';
  tituloCell.font = { bold: true, size: 18, color: { argb: COLOR_NOATUM_BLUE } };
  tituloCell.alignment = { vertical: 'bottom' };
  ws.getRow(1).height = 30;

  ws.mergeCells('D2:H2');
  const subCell = ws.getCell('D2');
  subCell.value = `Período: ${tituloPeriodo(period)}  ·  Rango: ${ranking.desde} a ${ranking.hasta}  ·  Generado el ${hoyChile.fecha} ${hoyChile.hora.slice(0, 5)}`;
  subCell.font = { size: 10, italic: true, color: { argb: COLOR_MUTED } };
  subCell.alignment = { vertical: 'top' };

  r = 4;

  const statsA = period === 'historico' ? sumaHistorico(historico, 'A') : ranking.porTurno.A;
  const statsB = period === 'historico' ? sumaHistorico(historico, 'B') : ranking.porTurno.B;
  const valoresA = statsRowValues(statsA);
  const valoresB = statsRowValues(statsB);

  // ---- Puntos totales: aparte del desglose, como número grande — si
  // fuera una fila más de la tabla de abajo, su barra de datos
  // aplastaría visualmente las demás (los puntos son la suma de casi
  // todo lo demás, siempre el valor más grande de la columna). ----
  filaSeccion(ws, r, 'C', 'PUNTOS TOTALES'); r += 1;
  const filaPuntos = r;
  ws.getCell(`A${filaPuntos}`).value = 'Puntos';
  ws.getCell(`A${filaPuntos}`).font = { bold: true, size: 10, color: { argb: COLOR_TEXT } };
  const cellPtsA = ws.getCell(`B${filaPuntos}`);
  cellPtsA.value = valoresA[0];
  cellPtsA.font = { bold: true, size: 16, color: { argb: COLOR_TURNO_A } };
  cellPtsA.alignment = { horizontal: 'center' };
  const cellPtsB = ws.getCell(`C${filaPuntos}`);
  cellPtsB.value = valoresB[0];
  cellPtsB.font = { bold: true, size: 16, color: { argb: COLOR_TURNO_B } };
  cellPtsB.alignment = { horizontal: 'center' };
  ws.getRow(filaPuntos).height = 26;
  r += 2;

  // ---- Desglose por tipo (conteo de guías/operaciones) — el
  // "gráfico" de barras real, todas las filas en la misma escala. ----
  filaSeccion(ws, r, 'C', 'DESGLOSE POR TIPO'); r += 1;
  filaEncabezado(ws, r, ['Tipo', 'Turno A', 'Turno B']); r += 1;
  const desgloseInicio = r;
  // Índices 1-7 de METRICAS_LABELS (todo menos Puntos y las 3 cantidades
  // en unidades, que van en su propia tabla más abajo). "Desde marzo"
  // solo trae Recepciones/Despachos/Chequeos — el resto no existe en
  // ese seguimiento y se omite en vez de mostrar un 0 engañoso.
  const indicesDesglose = period === 'historico' ? [1, 2, 3] : [1, 2, 3, 4, 5, 6, 7];
  indicesDesglose.forEach((i) => {
    filaDatos(ws, r, [METRICAS_LABELS[i], valoresA[i], valoresB[i]], { zebra: (r - desgloseInicio) % 2 === 1 });
    r += 1;
  });
  dataBar(ws, `B${desgloseInicio}:B${r - 1}`, COLOR_TURNO_A);
  dataBar(ws, `C${desgloseInicio}:C${r - 1}`, COLOR_TURNO_B);
  r += 1;

  // ---- Cantidad en unidades (solo períodos en vivo — "Desde marzo"
  // no las trae, ver comentario en sumaHistorico). ----
  if (period !== 'historico') {
    filaSeccion(ws, r, 'C', 'CANTIDAD EN UNIDADES'); r += 1;
    filaEncabezado(ws, r, ['Tipo', 'Turno A', 'Turno B']); r += 1;
    const cantidadInicio = r;
    [8, 9, 10].forEach((i) => {
      filaDatos(ws, r, [METRICAS_LABELS[i], valoresA[i], valoresB[i]], { zebra: (r - cantidadInicio) % 2 === 1 });
      r += 1;
    });
    dataBar(ws, `B${cantidadInicio}:B${r - 1}`, COLOR_TURNO_A);
    dataBar(ws, `C${cantidadInicio}:C${r - 1}`, COLOR_TURNO_B);
    r += 1;
  }

  // ---- Estado de cada cuadrilla hoy ----
  filaSeccion(ws, r, 'C', `ESTADO HOY (${hoyChile.fecha})`); r += 1;
  filaDatos(ws, r, ['Turno A', estadoTexto(ranking.estado?.A), ''], { zebra: false, bold: true }); r += 1;
  filaDatos(ws, r, ['Turno B', estadoTexto(ranking.estado?.B), ''], { zebra: true, bold: true }); r += 1;
  r += 1;

  // ---- Integrantes ----
  filaSeccion(ws, r, 'C', 'INTEGRANTES DE CADA TURNO'); r += 1;
  const maxIntegrantes = Math.max(TURNO_INTEGRANTES.A.length, TURNO_INTEGRANTES.B.length);
  filaEncabezado(ws, r, ['#', 'Turno A', 'Turno B']); r += 1;
  const integrantesInicio = r;
  for (let i = 0; i < maxIntegrantes; i++) {
    filaDatos(ws, r, [i + 1, TURNO_INTEGRANTES.A[i] || '', TURNO_INTEGRANTES.B[i] || ''], { zebra: (r - integrantesInicio) % 2 === 1 });
    r += 1;
  }
  r += 1;

  if (period !== 'historico') {
    // ---- Avance día a día ----
    if (ranking.porDia?.length > 1) {
      filaSeccion(ws, r, 'C', 'AVANCE DÍA A DÍA (PUNTOS)'); r += 1;
      filaEncabezado(ws, r, ['Fecha', 'Turno A', 'Turno B']); r += 1;
      const diaInicio = r;
      ranking.porDia.forEach((d) => {
        filaDatos(ws, r, [d.fecha, d.A.puntos, d.B.puntos], { zebra: (r - diaInicio) % 2 === 1 });
        r += 1;
      });
      dataBar(ws, `B${diaInicio}:B${r - 1}`, COLOR_TURNO_A);
      dataBar(ws, `C${diaInicio}:C${r - 1}`, COLOR_TURNO_B);
      r += 1;
    }

    // ---- Ranking por persona ----
    if (ranking.porPersona?.length > 0) {
      filaSeccion(ws, r, 'H', 'RANKING POR PERSONA'); r += 1;
      filaEncabezado(ws, r, ['#', 'Nombre', 'Rol', 'Recep.', 'Desp.', 'Cheq.', 'Otros*', 'Puntos']); r += 1;
      const personaInicio = r;
      ranking.porPersona.forEach((p, i) => {
        const otros = (p.materialesMovidos || 0) + (p.protocolos || 0) + (p.cargaCamion || 0) + (p.descargaCamion || 0);
        filaDatos(ws, r, [i + 1, p.name, roleLabel(p.role), p.recepciones || 0, p.despachos || 0, p.chequeos || 0, otros, p.puntos], { zebra: (r - personaInicio) % 2 === 1 });
        r += 1;
      });
      dataBar(ws, `H${personaInicio}:H${r - 1}`, COLOR_NOATUM_BLUE);
      ws.getCell(`A${r}`).value = '* Reubicaciones + protocolos + carga/descarga de camión.';
      ws.getCell(`A${r}`).font = { size: 8, italic: true, color: { argb: COLOR_MUTED } };
      r += 2;
    }

    // ---- Por rol ----
    if (ranking.porRol?.length > 0) {
      filaSeccion(ws, r, 'C', 'AVANCE POR ROL'); r += 1;
      filaEncabezado(ws, r, ['Rol', 'Total operaciones', 'Puntos']); r += 1;
      const rolInicio = r;
      ranking.porRol.forEach((rr) => {
        filaDatos(ws, r, [roleLabel(rr.role), rr.total, rr.puntos], { zebra: (r - rolInicio) % 2 === 1 });
        r += 1;
      });
      dataBar(ws, `C${rolInicio}:C${r - 1}`, COLOR_NOATUM_BLUE);
      r += 1;
    }
  } else {
    // ---- Histórico mensual (Desde marzo) ----
    const categorias = [
      { key: 'recepciones', titulo: 'RECEPCIONES POR MES (GUÍAS)' },
      { key: 'chequeos', titulo: 'CHEQUEOS POR MES (GUÍAS)' },
      { key: 'despachos', titulo: 'DESPACHOS POR MES (GUÍAS)' },
    ];
    for (const cat of categorias) {
      filaSeccion(ws, r, 'C', cat.titulo); r += 1;
      filaEncabezado(ws, r, ['Mes', 'Turno A', 'Turno B']); r += 1;
      const inicio = r;
      let totalA = 0;
      let totalB = 0;
      (historico || []).forEach((m) => {
        const a = m.A?.[cat.key] || 0;
        const b = m.B?.[cat.key] || 0;
        totalA += a;
        totalB += b;
        filaDatos(ws, r, [m.mes, a, b], { zebra: (r - inicio) % 2 === 1 });
        r += 1;
      });
      dataBar(ws, `B${inicio}:B${r - 1}`, COLOR_TURNO_A);
      dataBar(ws, `C${inicio}:C${r - 1}`, COLOR_TURNO_B);
      const n = (historico || []).length || 1;
      filaDatos(ws, r, ['Total', totalA, totalB], { bold: true }); r += 1;
      filaDatos(ws, r, ['Promedio/mes', Math.round(totalA / n), Math.round(totalB / n)], { bold: false }); r += 1;
      r += 1;
    }
  }

  // ---- Pie ----
  ws.mergeCells(`A${r}:H${r}`);
  const pie = ws.getCell(`A${r}`);
  pie.value = `Generado automáticamente desde Noatum ERP por ${generadoPor?.name || '—'} (${generadoPor?.username || '—'}) — uso interno.`;
  pie.font = { size: 8, italic: true, color: { argb: COLOR_MUTED } };

  return workbook;
}
