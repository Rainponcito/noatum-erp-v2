import ExcelJS from 'exceljs';
import path from 'node:path';
import fs from 'node:fs';

// Construye el reporte Excel de "Camiones por Turno" — función PURA
// (no toca Supabase ni sesión), mismo criterio que
// lib/excel/rankingReporteExcel.js: app/api/actividad/camiones/export/route.js
// se queda solo con auth + traer datos + responder el archivo.
const COLOR_NOATUM_BLUE = 'FF2A78D6';
const COLOR_TURNO_A = 'FFF59E0B'; // amber, mismo que TURNOS.A.color en CamionesTurnoView
const COLOR_TURNO_B = 'FF6366F1'; // indigo, mismo que TURNOS.B.color
const COLOR_HEADER_TEXT = 'FFFFFFFF';
const COLOR_SECTION_BG = 'FFEFF3F8';
const COLOR_ZEBRA = 'FFF8FAFC';
const COLOR_BORDER = 'FFD8E0EA';
const COLOR_TEXT = 'FF1E293B';
const COLOR_MUTED = 'FF64748B';

const THIN_BORDER = { style: 'thin', color: { argb: COLOR_BORDER } };
const ALL_BORDERS = { top: THIN_BORDER, left: THIN_BORDER, bottom: THIN_BORDER, right: THIN_BORDER };

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function mesLabel(ym) {
  const [y, m] = ym.split('-');
  return `${MESES[Number(m) - 1] || ym} ${y}`;
}

function filaSeccion(ws, rowIndex, hastaCol, texto) {
  ws.mergeCells(`A${rowIndex}:${hastaCol}${rowIndex}`);
  const cell = ws.getCell(`A${rowIndex}`);
  cell.value = texto;
  cell.font = { bold: true, size: 11, color: { argb: COLOR_NOATUM_BLUE } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_SECTION_BG } };
  cell.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(rowIndex).height = 22;
}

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

function filaDatos(ws, rowIndex, valores, { zebra = false, bold = false, align } = {}) {
  const row = ws.getRow(rowIndex);
  valores.forEach((v, i) => {
    const cell = row.getCell(i + 1);
    cell.value = v;
    cell.font = { size: 10, color: { argb: COLOR_TEXT }, bold };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebra ? COLOR_ZEBRA : 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: align?.[i] || (i === 0 ? 'left' : 'center') };
    cell.border = ALL_BORDERS;
  });
  row.commit();
}

// Barra de datos nativa de Excel — mismo "gráfico" que usa el reporte de
// Avance por Turno (ExcelJS no soporta gráficos de Excel de verdad).
function dataBar(ws, ref, argbColor) {
  ws.addConditionalFormatting({
    ref,
    rules: [{ type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: argbColor }, priority: 1 }],
  });
}

// `camiones` = lo que devuelve getCamiones() (app/api/actividad/camiones/route.js),
// ya ordenado por fecha ascendente. `generadoPor` = { name, username }.
export async function buildCamionesWorkbook({ camiones, generadoPor, hoyChile }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Noatum ERP';
  workbook.created = new Date();

  const total = camiones.length;
  const totalA = camiones.filter((c) => c.turno === 'A').length;
  const totalB = camiones.filter((c) => c.turno === 'B').length;
  const diasConRegistro = new Set(camiones.map((c) => c.fecha)).size;
  const promedioDiario = diasConRegistro ? total / diasConRegistro : 0;
  const desde = camiones[0]?.fecha || '—';
  const hasta = camiones[camiones.length - 1]?.fecha || '—';

  // ---- Hoja 1: Resumen ----
  const ws = workbook.addWorksheet('Resumen', {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1 },
    views: [{ showGridLines: false }],
  });
  ws.columns = [{ key: 'c1', width: 30 }, { key: 'c2', width: 16 }, { key: 'c3', width: 16 }];

  let r = 1;
  const logoPath = path.join(process.cwd(), 'public', 'logo.png');
  if (fs.existsSync(logoPath)) {
    const imageId = workbook.addImage({ buffer: fs.readFileSync(logoPath), extension: 'png' });
    ws.addImage(imageId, { tl: { col: 0, row: 0.15 }, ext: { width: 190, height: 46 } });
  }
  ws.mergeCells('D1:H1');
  const tituloCell = ws.getCell('D1');
  tituloCell.value = 'Camiones por Turno';
  tituloCell.font = { bold: true, size: 18, color: { argb: COLOR_NOATUM_BLUE } };
  tituloCell.alignment = { vertical: 'bottom' };
  ws.getRow(1).height = 30;

  ws.mergeCells('D2:H2');
  const subCell = ws.getCell('D2');
  subCell.value = `Rango: ${desde} a ${hasta}  ·  Generado el ${hoyChile.fecha} ${hoyChile.hora.slice(0, 5)}`;
  subCell.font = { size: 10, italic: true, color: { argb: COLOR_MUTED } };
  subCell.alignment = { vertical: 'top' };

  r = 4;

  // ---- Totales grandes (mismo tratamiento que "PUNTOS TOTALES" del
  // reporte de Avance por Turno) ----
  filaSeccion(ws, r, 'C', 'TOTALES'); r += 1;
  const filaTot = r;
  ws.getCell(`A${filaTot}`).value = 'Total camiones';
  ws.getCell(`A${filaTot}`).font = { bold: true, size: 10, color: { argb: COLOR_TEXT } };
  const cellTotA = ws.getCell(`B${filaTot}`);
  cellTotA.value = totalA;
  cellTotA.font = { bold: true, size: 16, color: { argb: COLOR_TURNO_A } };
  cellTotA.alignment = { horizontal: 'center' };
  const cellTotB = ws.getCell(`C${filaTot}`);
  cellTotB.value = totalB;
  cellTotB.font = { bold: true, size: 16, color: { argb: COLOR_TURNO_B } };
  cellTotB.alignment = { horizontal: 'center' };
  ws.getRow(filaTot).height = 26;
  r += 1;
  filaDatos(ws, r, ['Total combinado', total, ''], { bold: true }); r += 1;
  filaDatos(ws, r, ['Días con registro', diasConRegistro, ''], { zebra: true }); r += 1;
  filaDatos(ws, r, ['Promedio diario', Math.round(promedioDiario * 10) / 10, ''], { zebra: false }); r += 2;

  // ---- Camiones por mes ----
  const porMes = new Map();
  for (const c of camiones) {
    const ym = c.fecha.slice(0, 7);
    if (!porMes.has(ym)) porMes.set(ym, { A: 0, B: 0 });
    porMes.get(ym)[c.turno] += 1;
  }
  const meses = [...porMes.keys()].sort();

  filaSeccion(ws, r, 'C', 'CAMIONES POR MES'); r += 1;
  filaEncabezado(ws, r, ['Mes', 'Turno A', 'Turno B']); r += 1;
  const mesInicio = r;
  let sumaA = 0;
  let sumaB = 0;
  meses.forEach((ym) => {
    const { A, B } = porMes.get(ym);
    sumaA += A;
    sumaB += B;
    filaDatos(ws, r, [mesLabel(ym), A, B], { zebra: (r - mesInicio) % 2 === 1 });
    r += 1;
  });
  dataBar(ws, `B${mesInicio}:B${r - 1}`, COLOR_TURNO_A);
  dataBar(ws, `C${mesInicio}:C${r - 1}`, COLOR_TURNO_B);
  const n = meses.length || 1;
  filaDatos(ws, r, ['Total', sumaA, sumaB], { bold: true }); r += 1;
  filaDatos(ws, r, ['Promedio/mes', Math.round(sumaA / n), Math.round(sumaB / n)], { zebra: true }); r += 2;

  ws.mergeCells(`A${r}:C${r}`);
  const pieResumen = ws.getCell(`A${r}`);
  pieResumen.value = `Generado automáticamente desde Noatum ERP por ${generadoPor?.name || '—'} (${generadoPor?.username || '—'}) — uso interno.`;
  pieResumen.font = { size: 8, italic: true, color: { argb: COLOR_MUTED } };

  // ---- Hoja 2: Detalle (un camión por fila) ----
  const wsDetalle = workbook.addWorksheet('Detalle', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 1 }],
  });
  wsDetalle.columns = [
    { key: 'fecha', width: 12 },
    { key: 'turno', width: 9 },
    { key: 'patente', width: 16 },
    { key: 'conductor', width: 26 },
    { key: 'proveedor', width: 24 },
    { key: 'guia', width: 14 },
  ];
  filaEncabezado(wsDetalle, 1, ['Fecha', 'Turno', 'Patente', 'Conductor', 'Proveedor', 'Guía']);
  camiones.forEach((c, i) => {
    filaDatos(wsDetalle, i + 2, [c.fecha, c.turno, c.patente || '—', c.conductor || '—', c.proveedor || '—', c.guia || '—'], {
      zebra: i % 2 === 1,
      align: ['left', 'center', 'left', 'left', 'left', 'left'],
    });
  });

  return workbook;
}
