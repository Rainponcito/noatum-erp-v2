import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatDisplay } from '@/lib/helpers';
import { getObjectBuffer } from '@/lib/storage/r2';
import NOATUM_LOGO_PNG_BASE64 from './logoBase64';

// ===========================================================================
// Generador del PDF del Protocolo de Preservación.
//
// A diferencia de la versión anterior (texto plano sin tablas ni bordes),
// este generador reproduce el formato REG-PRE-001 (Excel/PDF físico de
// Noatum Logistics) campo por campo, tabla por tabla: mismo header con
// logo + código/correlativo/revisión/fecha, misma grilla de datos
// generales, mismos bloques de instrumentos, mismas tablas de "Respaldo
// adjunto" (categoría de almacenamiento + nomenclatura de trabajos
// realizados), misma tabla de verificación de actividad con checkboxes de
// Cumple/No cumple/No aplica, mismo bloque de mantenimiento, comentarios,
// checkboxes finales, y una segunda página con las fotos Antes/Después y
// la tabla de firmas "Aprobado por" — porque ese PDF probablemente termina
// archivado junto con documentación del cliente (Fluor u otro) y tiene que
// verse igual al formato físico, no "parecido".
// ===========================================================================

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const MARGIN = 26;
const CONTENT_W = PAGE_W - MARGIN * 2;

const BAR_BLUE = rgb(0.114, 0.325, 0.486);
const HEADER_GRAY = rgb(0.827, 0.827, 0.827);
const BORDER_GRAY = rgb(0.45, 0.45, 0.45);
const TEXT_DARK = rgb(0.08, 0.08, 0.08);
const TEXT_MUTED = rgb(0.35, 0.35, 0.35);
const WHITE = rgb(1, 1, 1);
const GREEN_CHECK = rgb(0.28, 0.6, 0.32);
const ROSE_FILL = rgb(0.98, 0.88, 0.88);
const ROSE_TEXT = rgb(0.72, 0.15, 0.2);

// Nomenclatura de trabajos realizados: mismo listado y orden fijo que
// components/business/ProtocoloDigitalModal.jsx (TRABAJOS_REALIZADOS) y
// que la semilla del catálogo maestro — se repite acá en vez de leerlo de
// la base porque esta tabla del PDF replica una grilla fija de 6 filas
// del documento físico, no un listado administrable en tiempo real.
const TRABAJOS_REALIZADOS = [
  { codigo: 'L', label: 'Limpieza', color: rgb(0.86, 0.55, 0.72) },
  { codigo: 'G', label: 'Giro de Eje', color: rgb(0.93, 0.62, 0.32) },
  { codigo: 'C', label: 'Conexión Heater', color: rgb(0.55, 0.72, 0.9) },
  { codigo: 'I', label: 'Inspección Visual', color: rgb(0.64, 0.19, 0.21) },
  { codigo: 'M', label: 'Medición de Aislación', color: rgb(0.26, 0.56, 0.54) },
  { codigo: 'R', label: 'Resguardo / Tapado', color: rgb(0.53, 0.42, 0.68) },
];

const CATEGORIAS_ALMACENAMIENTO = [
  'Almacenamiento en el exterior',
  'Almacenamiento en exterior, cubierto al aire libre, sobre suelo firme y drenado',
  'Almacenamiento en el exterior con Heater',
  'Almacenamiento en interior',
  'Almacenamiento con clima controlado',
];

// Pistas fijas de la columna "Observaciones" de la tabla de verificación
// de actividad — el formato físico las imprime siempre para ciertas
// actividades (para que el técnico sepa qué anotar), tenga o no un valor
// cargado todavía. No salen de `unidad` porque no coinciden 1 a 1 (ej.
// "Control de Presión" tiene unidad PSI pero no imprime pista).
const OBSERVACION_PLACEHOLDER = {
  '02': 'Valor T°:',
  '03': '% HR:',
  '05': 'Valor de Voltaje:',
  '06': 'Valor de Amperaje:',
  '08': 'Valores Obtenidos:',
  '10': 'Tipo:',
};

const ROLES_FIRMA = [
  { rol: 'Técnico Noatum', columna: 'TÉCNICO NOATUM' },
  { rol: 'Supervisor Noatum', columna: 'SUPERVISOR NOATUM' },
  { rol: 'Toma de conocimiento (cliente)', columna: 'TOMA DE CONOCIMIENTO (CLIENTE)' },
];

let logoBufferCache = null;
function loadLogoBuffer() {
  if (!logoBufferCache) logoBufferCache = Buffer.from(NOATUM_LOGO_PNG_BASE64, 'base64');
  return logoBufferCache;
}

function wrapText(text, font, size, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(test, size) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

// Trunca a una sola línea con "…" si no entra en el ancho disponible —
// para celdas de grilla (valores de datos generales/instrumentos) que
// deben mantener su alto de fila fijo, a diferencia de Observaciones u
// Comentarios que sí hacen wrap a varias líneas.
function truncateToWidth(text, font, size, maxWidth) {
  const str = text == null ? '' : String(text);
  if (font.widthOfTextAtSize(str, size) <= maxWidth) return str;
  let lo = 0;
  let hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = str.slice(0, mid) + '…';
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? str.slice(0, lo) + '…' : '…';
}

function fechaCL(iso) {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) return formatDisplay(iso.slice(0, 10));
  return iso;
}

function isPng(buffer, contentType = '') {
  return contentType.includes('png') || (buffer?.[0] === 0x89 && buffer?.[1] === 0x50 && buffer?.[2] === 0x4e && buffer?.[3] === 0x47);
}

function isJpeg(buffer, contentType = '') {
  return contentType.includes('jpeg') || contentType.includes('jpg') || (buffer?.[0] === 0xff && buffer?.[1] === 0xd8);
}

async function embedImage(doc, obj) {
  if (!obj?.buffer) return null;
  if (isPng(obj.buffer, obj.contentType)) return doc.embedPng(obj.buffer);
  if (isJpeg(obj.buffer, obj.contentType)) return doc.embedJpg(obj.buffer);
  return null;
}

export async function generarProtocoloPdf({
  protocolo,
  item,
  instrumentos = [],
  actividades = [],
  aprobaciones = [],
  evidencias = [],
}) {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logoPng = await doc.embedPng(loadLogoBuffer());

  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  function newBlankPage() {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
  }

  function ensureSpace(height) {
    if (y - height < MARGIN) newBlankPage();
  }

  // --- primitivas de dibujo ---------------------------------------------
  function rect(x, rowY, w, h, { fill, border = BORDER_GRAY, borderWidth = 0.75 } = {}) {
    page.drawRectangle({ x, y: rowY, width: w, height: h, color: fill, borderColor: border, borderWidth });
  }
  function hline(x, lineY, w, { color = BORDER_GRAY, thickness = 0.75 } = {}) {
    page.drawLine({ start: { x, y: lineY }, end: { x: x + w, y: lineY }, thickness, color });
  }
  function vline(x, y1, y2, { color = BORDER_GRAY, thickness = 0.75 } = {}) {
    page.drawLine({ start: { x, y: y1 }, end: { x, y: y2 }, thickness, color });
  }
  function txt(str, x, ty, font, size, color, { align, width } = {}) {
    const s = str == null ? '' : String(str);
    let dx = x;
    if (align === 'center' && width != null) dx = x + Math.max(0, (width - font.widthOfTextAtSize(s, size)) / 2);
    else if (align === 'right' && width != null) dx = x + Math.max(0, width - font.widthOfTextAtSize(s, size));
    page.drawText(s, { x: dx, y: ty, size, font, color });
  }
  function checkboxBox(x, cy, size, checked) {
    rect(x, cy, size, size, { fill: checked ? GREEN_CHECK : WHITE, border: rgb(0.3, 0.3, 0.3), borderWidth: 0.9 });
    if (checked) {
      page.drawLine({ start: { x: x + size * 0.18, y: cy + size * 0.45 }, end: { x: x + size * 0.4, y: cy + size * 0.18 }, thickness: 1.1, color: WHITE });
      page.drawLine({ start: { x: x + size * 0.4, y: cy + size * 0.18 }, end: { x: x + size * 0.85, y: cy + size * 0.78 }, thickness: 1.1, color: WHITE });
    }
  }
  // Barra de sección (fondo azul, texto blanco) — títulos tipo "RESPALDO
  // ADJUNTO", "MANTENIMIENTO", "COMENTARIOS".
  function sectionBar(label, { align = 'center' } = {}) {
    ensureSpace(18);
    const h = 16;
    rect(MARGIN, y - h, CONTENT_W, h, { fill: BAR_BLUE, border: BAR_BLUE });
    txt(label, MARGIN + 6, y - h + 5, fontBold, 8.5, WHITE, { align, width: CONTENT_W - 12 });
    y -= h;
  }
  // Sub-header gris (fondo gris claro, texto negro) — "CATEGORÍA DE
  // ALMACENAMIENTO", "NOMENCLATURA TRABAJOS REALIZADOS", "Antes"/"Después".
  function grayHeader(x, w, label, { align = 'left' } = {}) {
    const h = 14;
    rect(x, y - h, w, h, { fill: HEADER_GRAY, border: BORDER_GRAY });
    txt(label, x + 5, y - h + 4, fontBold, 7.5, TEXT_DARK, { align, width: w - 10 });
    y -= h;
  }

  // --- 1. Header: logo | título | código/correlativo/revisión/fecha ----
  function drawHeader() {
    const h = 60;
    ensureSpace(h);
    const logoColW = 140;
    const codeColW = 185;
    const titleColW = CONTENT_W - logoColW - codeColW;
    const top = y;
    const bottom = y - h;

    rect(MARGIN, bottom, CONTENT_W, h, { border: rgb(0, 0, 0), borderWidth: 1 });
    vline(MARGIN + logoColW, bottom, top, { color: rgb(0, 0, 0), thickness: 1 });
    vline(MARGIN + logoColW + titleColW, bottom, top, { color: rgb(0, 0, 0), thickness: 1 });

    const logoW = logoColW - 24;
    const logoH = logoW / (logoPng.width / logoPng.height);
    page.drawImage(logoPng, { x: MARGIN + 12, y: bottom + (h - logoH) / 2, width: logoW, height: logoH });

    txt('PROTOCOLO', MARGIN + logoColW, top - 24, fontBold, 13, TEXT_DARK, { align: 'center', width: titleColW });
    txt('EQUIPOS EN PRESERVACIÓN', MARGIN + logoColW, top - 39, fontBold, 10, TEXT_DARK, { align: 'center', width: titleColW });

    const codeX = MARGIN + logoColW + titleColW;
    const rows = [
      ['Código:', protocolo.datos_generales?.codigo],
      ['Correlativo:', protocolo.numero_protocolo],
      ['Revisión formato:', protocolo.datos_generales?.revision],
      ['Fecha formato:', fechaCL(protocolo.datos_generales?.fechaFormato)],
    ];
    const rowH = h / rows.length;
    const labelW = 98;
    vline(codeX + labelW, bottom, top, { thickness: 0.6 });
    rows.forEach(([label, value], i) => {
      const rowTop = top - i * rowH;
      if (i > 0) hline(codeX, rowTop, codeColW, { thickness: 0.6 });
      const baseline = rowTop - rowH + rowH / 2 - 3;
      txt(label, codeX + 4, baseline, fontBold, 7, TEXT_DARK);
      txt(truncateToWidth(value, fontRegular, 7.5, codeColW - labelW - 8), codeX + labelW + 4, baseline, fontRegular, 7.5, TEXT_DARK);
    });

    y = bottom;
  }

  drawHeader();
  y -= 6;

  // --- 2. Datos generales (grilla de 5 filas) ---------------------------
  {
    const dg = protocolo.datos_generales || {};
    const ident = protocolo.identificacion || {};
    const half = CONTENT_W / 2;
    const labelW = 120;
    const rowH = 15;
    const filas = [
      ['OBRA:', dg.obra, 'PO/OC ASOCIADA:', dg.poOc],
      ['ÁREA:', dg.area, 'PROVEEDOR:', protocolo.proveedor],
      ['SERIE / TAG EQUIPO:', ident.serieTag, 'SECTOR:', protocolo.ubicacion],
      ['NOMBRE DE EQUIPO:', ident.nombreEquipo, 'FECHA DE TRABAJO:', fechaCL(protocolo.fecha_trabajo)],
    ];
    ensureSpace(rowH * filas.length + 18);
    for (const [l1, v1, l2, v2] of filas) {
      rect(MARGIN, y - rowH, CONTENT_W, rowH);
      vline(MARGIN + half, y - rowH, y, { thickness: 0.6 });
      vline(MARGIN + labelW, y - rowH, y, { thickness: 0.6 });
      vline(MARGIN + half + labelW, y - rowH, y, { thickness: 0.6 });
      const baseline = y - rowH + 4.5;
      txt(l1, MARGIN + 4, baseline, fontBold, 7.5, TEXT_DARK);
      txt(truncateToWidth(v1, fontRegular, 8, half - labelW - 8), MARGIN + labelW + 4, baseline, fontRegular, 8, TEXT_DARK);
      txt(l2, MARGIN + half + 4, baseline, fontBold, 7.5, TEXT_DARK);
      txt(truncateToWidth(v2, fontRegular, 8, half - labelW - 8), MARGIN + half + labelW + 4, baseline, fontRegular, 8, TEXT_DARK);
      y -= rowH;
    }
    // Fila final: especificaciones de referencia, ancho completo.
    const labelW2 = 190;
    const rowH2 = 18;
    rect(MARGIN, y - rowH2, CONTENT_W, rowH2);
    vline(MARGIN + labelW2, y - rowH2, y, { thickness: 0.6 });
    txt('ESPECIFICACIONES DE REFERENCIA:', MARGIN + 4, y - rowH2 + 6, fontBold, 7.5, TEXT_DARK);
    txt(truncateToWidth(ident.especificaciones, fontRegular, 8, CONTENT_W - labelW2 - 8), MARGIN + labelW2 + 4, y - rowH2 + 6, fontRegular, 8, TEXT_DARK);
    y -= rowH2;
  }
  y -= 6;

  // --- 3. INSTRUMENTO DE MEDICIÓN (barra + Aplica/No aplica) ------------
  const instrumentosAplican = instrumentos.filter((i) => i.aplica !== false);
  const aplicaInstrumentos = instrumentosAplican.length > 0;
  {
    ensureSpace(18);
    const h = 16;
    rect(MARGIN, y - h, CONTENT_W, h, { fill: BAR_BLUE, border: BAR_BLUE });
    txt('INSTRUMENTO DE MEDICIÓN', MARGIN + 6, y - h + 5, fontBold, 8.5, WHITE);

    const boxSize = 9;
    let cx = MARGIN + CONTENT_W - 8 - boxSize;
    checkboxBox(cx, y - h + 3.5, boxSize, !aplicaInstrumentos);
    cx -= 60;
    txt('No Aplica', cx, y - h + 5, fontBold, 7.5, WHITE);
    cx -= 10 + boxSize;
    checkboxBox(cx, y - h + 3.5, boxSize, aplicaInstrumentos);
    cx -= 42;
    txt('Aplica', cx, y - h + 5, fontBold, 7.5, WHITE);
    y -= h;
  }

  // --- 4. Bloques de instrumentos (3 filas x 4 columnas c/u) ------------
  if (aplicaInstrumentos) {
    const half = CONTENT_W / 2;
    const labelW1 = 112;
    const labelW2 = 150;
    const rowH = 14;
    const blockH = rowH * 3;

    for (const inst of instrumentosAplican) {
      ensureSpace(blockH + 2);
      const vencida = inst.fecha_vencimiento_calibracion && inst.fecha_vencimiento_calibracion < new Date().toISOString().slice(0, 10);
      rect(MARGIN, y - blockH, CONTENT_W, blockH, { borderWidth: 1 });
      hline(MARGIN, y - rowH, CONTENT_W, { thickness: 0.6 });
      hline(MARGIN, y - rowH * 2, CONTENT_W, { thickness: 0.6 });
      vline(MARGIN + half, y - blockH, y, { thickness: 0.6 });
      vline(MARGIN + labelW1, y - blockH, y, { thickness: 0.6 });
      vline(MARGIN + half + labelW2, y - blockH, y, { thickness: 0.6 });

      const filas = [
        ['Instrumento utilizado', inst.instrumento, 'Marca:', inst.marca],
        ['N° de SERIE:', inst.serie, 'Modelo:', inst.modelo],
        ['N° de Certificado:', inst.certificado, 'Fecha Venc. de calibración:', fechaCL(inst.fecha_vencimiento_calibracion)],
      ];
      filas.forEach(([l1, v1, l2, v2], i) => {
        const rowTop = y - i * rowH;
        const baseline = rowTop - rowH + 4;
        txt(l1, MARGIN + 4, baseline, fontBold, 7, TEXT_DARK);
        txt(truncateToWidth(v1, fontRegular, 7.5, half - labelW1 - 8), MARGIN + labelW1 + 4, baseline, fontRegular, 7.5, TEXT_DARK);
        txt(l2, MARGIN + half + 4, baseline, fontBold, 7, TEXT_DARK);
        const isCalibracion = i === 2;
        if (isCalibracion && vencida) {
          rect(MARGIN + half + labelW2, rowTop - rowH, half - labelW2, rowH, { fill: ROSE_FILL, border: BORDER_GRAY, borderWidth: 0.6 });
          txt(truncateToWidth(v2, fontBold, 7.5, half - labelW2 - 8), MARGIN + half + labelW2 + 4, baseline, fontBold, 7.5, ROSE_TEXT);
        } else {
          txt(truncateToWidth(v2, fontRegular, 7.5, half - labelW2 - 8), MARGIN + half + labelW2 + 4, baseline, fontRegular, 7.5, TEXT_DARK);
        }
      });
      y -= blockH + 2;
    }
  }
  y -= 4;

  // --- 5. RESPALDO ADJUNTO ------------------------------------------------
  sectionBar('RESPALDO ADJUNTO');

  // --- 6. Categoría de almacenamiento | Nomenclatura trabajos realizados
  {
    const gap = 5;
    const colW = (CONTENT_W - gap) / 2;
    const leftX = MARGIN;
    const rightX = MARGIN + colW + gap;
    const headerH = 14;
    const leftRowH = 14.5;
    const leftBodyH = leftRowH * CATEGORIAS_ALMACENAMIENTO.length;
    const rightRowH = leftBodyH / TRABAJOS_REALIZADOS.length;
    const totalH = headerH + leftBodyH;
    ensureSpace(totalH + 6);
    const top = y;

    // Izquierda: categoría de almacenamiento
    grayHeader(leftX, colW, 'CATEGORÍA DE ALMACENAMIENTO');
    const catSeleccionada = protocolo.condiciones_almacenamiento?.categoria;
    CATEGORIAS_ALMACENAMIENTO.forEach((cat) => {
      const rowTop = y;
      rect(leftX, rowTop - leftRowH, colW, leftRowH, { borderWidth: 0.6 });
      const lines = wrapText(cat, fontRegular, 7, colW - 26);
      txt(lines[0], leftX + 4, rowTop - leftRowH + (lines.length > 1 ? 8 : 4.5), fontRegular, 7, TEXT_DARK);
      if (lines[1]) txt(lines[1], leftX + 4, rowTop - leftRowH + 2, fontRegular, 7, TEXT_DARK);
      checkboxBox(leftX + colW - 18, rowTop - leftRowH + (leftRowH - 9) / 2, 9, catSeleccionada === cat);
      y -= leftRowH;
    });

    // Derecha: nomenclatura trabajos realizados
    y = top;
    grayHeader(rightX, colW, 'NOMENCLATURA TRABAJOS REALIZADOS', { align: 'center' });
    const seleccionados = protocolo.datos_generales?.trabajosRealizados || [];
    TRABAJOS_REALIZADOS.forEach((t) => {
      const rowTop = y;
      rect(rightX, rowTop - rightRowH, colW, rightRowH, { borderWidth: 0.6 });
      const checked = seleccionados.includes(t.codigo);
      checkboxBox(rightX + 5, rowTop - rightRowH + (rightRowH - 9) / 2, 9, checked);
      const badgeX = rightX + 20;
      const badgeSize = Math.min(11, rightRowH - 4);
      rect(badgeX, rowTop - rightRowH + (rightRowH - badgeSize) / 2, badgeSize, badgeSize, { fill: t.color, border: t.color });
      txt(t.codigo, badgeX, rowTop - rightRowH + (rightRowH - badgeSize) / 2 + badgeSize / 2 - 3, fontBold, 7, WHITE, { align: 'center', width: badgeSize });
      txt(t.label, badgeX + badgeSize + 6, rowTop - rightRowH + rightRowH / 2 - 3, fontRegular, 7.5, TEXT_DARK);
      y -= rightRowH;
    });

    y = top - totalH;
  }
  y -= 6;

  // --- 7. Verificación de la actividad -----------------------------------
  {
    const colActividad = 175;
    const colCumple = 46;
    const colNoCumple = 56;
    const colNoAplica = 50;
    const colObs = CONTENT_W - colActividad - colCumple - colNoCumple - colNoAplica;
    const cols = [
      { x: MARGIN, w: colActividad, label: 'Verificación de la actividad' },
      { x: MARGIN + colActividad, w: colCumple, label: 'Cumple' },
      { x: MARGIN + colActividad + colCumple, w: colNoCumple, label: 'No cumple' },
      { x: MARGIN + colActividad + colCumple + colNoCumple, w: colNoAplica, label: 'No aplica' },
      { x: MARGIN + colActividad + colCumple + colNoCumple + colNoAplica, w: colObs, label: 'Observaciones' },
    ];
    const headerH = 16;
    ensureSpace(headerH + 14);
    const headerTop = y;
    rect(MARGIN, y - headerH, CONTENT_W, headerH, { fill: HEADER_GRAY });
    cols.forEach((c) => {
      txt(c.label, c.x + 3, y - headerH + 5, fontBold, 7.5, TEXT_DARK, { align: 'center', width: c.w - 6 });
    });
    for (let i = 1; i < cols.length; i++) vline(cols[i].x, y - headerH, y, { thickness: 0.6 });
    y -= headerH;

    for (const act of actividades) {
      const placeholder = OBSERVACION_PLACEHOLDER[act.codigo];
      const obsText = [placeholder, act.observacion].filter(Boolean).join(' ');
      const obsLines = wrapText(obsText, fontRegular, 7, colObs - 8);
      const actLines = wrapText(`${act.codigo}. ${act.nombre}`, fontBold, 7.5, colActividad - 6);
      const rowH = Math.max(14, 8 + Math.max(obsLines.length, actLines.length) * 8.5);
      ensureSpace(rowH);
      const rowTop = y;
      rect(MARGIN, rowTop - rowH, CONTENT_W, rowH, { borderWidth: 0.6 });
      for (let i = 1; i < cols.length; i++) vline(cols[i].x, rowTop - rowH, rowTop, { thickness: 0.6 });

      actLines.forEach((line, i) => txt(line, cols[0].x + 3, rowTop - 10 - i * 9, fontBold, 7.5, TEXT_DARK));

      const markCol = act.cumple === 'CUMPLE' ? 1 : act.cumple === 'NO_CUMPLE' ? 2 : act.cumple === 'NO_APLICA' ? 3 : -1;
      if (markCol >= 0) {
        txt('X', cols[markCol].x, rowTop - rowH / 2 - 3, fontBold, 9, TEXT_DARK, { align: 'center', width: cols[markCol].w });
      }
      obsLines.forEach((line, i) => txt(line, cols[4].x + 3, rowTop - 10 - i * 8.5, fontRegular, 7, TEXT_MUTED));

      y -= rowH;
    }
  }
  y -= 6;

  // --- 8. MANTENIMIENTO ---------------------------------------------------
  sectionBar('MANTENIMIENTO');
  {
    const dg = protocolo.datos_generales || {};
    const half = CONTENT_W / 2;
    const labelW = 150;
    const rowH = 15;
    const filas = [
      ['Tipo de Mantención:', dg.tipoMantenimiento, 'Frecuencia de Mantenimiento:', dg.frecuencia],
      ['Disciplina:', dg.disciplina, 'Estado de Bodega:', dg.estadoBodega],
    ];
    ensureSpace(rowH * filas.length);
    for (const [l1, v1, l2, v2] of filas) {
      rect(MARGIN, y - rowH, CONTENT_W, rowH, { borderWidth: 0.6 });
      vline(MARGIN + half, y - rowH, y, { thickness: 0.6 });
      vline(MARGIN + labelW, y - rowH, y, { thickness: 0.6 });
      vline(MARGIN + half + labelW, y - rowH, y, { thickness: 0.6 });
      const baseline = y - rowH + 4.5;
      txt(l1, MARGIN + 4, baseline, fontBold, 7.5, TEXT_DARK);
      txt(truncateToWidth(v1, fontRegular, 8, half - labelW - 8), MARGIN + labelW + 4, baseline, fontRegular, 8, TEXT_DARK);
      txt(l2, MARGIN + half + 4, baseline, fontBold, 7.5, TEXT_DARK);
      txt(truncateToWidth(v2, fontRegular, 8, half - labelW - 8), MARGIN + half + labelW + 4, baseline, fontRegular, 8, TEXT_DARK);
      y -= rowH;
    }
  }
  y -= 6;

  // --- 9. COMENTARIOS ------------------------------------------------------
  sectionBar('COMENTARIOS');
  {
    const lines = wrapText(protocolo.observaciones || '', fontRegular, 8, CONTENT_W - 12);
    const boxH = Math.max(46, lines.length * 11 + 10);
    ensureSpace(boxH);
    rect(MARGIN, y - boxH, CONTENT_W, boxH, { borderWidth: 0.75 });
    lines.forEach((line, i) => txt(line, MARGIN + 6, y - 12 - i * 11, fontRegular, 8, TEXT_DARK));
    y -= boxH;
  }
  y -= 8;

  // --- 10. Checkboxes finales ---------------------------------------------
  {
    ensureSpace(18);
    const dg = protocolo.datos_generales || {};
    const opciones = [
      ['Protocolo Preservación', !!dg.protocoloPreservacion],
      ['Protocolo Entrega', !!dg.protocoloEntrega],
      ['Requiere visita Vendor', !!dg.requiereVisitaVendor],
    ];
    const slot = CONTENT_W / opciones.length;
    opciones.forEach(([label, checked], i) => {
      const x = MARGIN + i * slot;
      txt(label, x, y - 11, fontBold, 8, TEXT_DARK);
      checkboxBox(x + fontBold.widthOfTextAtSize(label, 8) + 8, y - 13, 10, checked);
    });
    y -= 18;
  }

  // ===========================================================================
  // Página 2 — Respaldo fotográfico + Aprobado por (siempre en página nueva,
  // igual que el documento físico).
  // ===========================================================================
  newBlankPage();

  async function embedEvidenciaImage(ev) {
    if (!ev?.object_key) return null;
    try {
      const obj = await getObjectBuffer(ev.object_key);
      if (!obj) return null;
      return await embedImage(doc, obj);
    } catch {
      return null;
    }
  }

  function drawImageGrid(images, boxX, boxY, boxW, boxH) {
    if (!images.length) return;
    const cols = images.length === 1 ? 1 : 2;
    const rows = Math.ceil(images.length / cols);
    const cellW = boxW / cols;
    const cellH = boxH / rows;
    images.forEach((img, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cellX = boxX + col * cellW;
      const cellY = boxY + boxH - (row + 1) * cellH;
      const pad = 8;
      const availW = cellW - pad * 2;
      const availH = cellH - pad * 2;
      const scale = Math.min(availW / img.width, availH / img.height, 1) || 1;
      const w = img.width * scale;
      const h = img.height * scale;
      page.drawImage(img, { x: cellX + (cellW - w) / 2, y: cellY + (cellH - h) / 2, width: w, height: h });
    });
  }

  sectionBar('RESPALDO FOTOGRAFICO');

  const evidenciasAntes = evidencias.filter((e) => e.categoria === 'ANTES');
  const evidenciasDespues = evidencias.filter((e) => e.categoria === 'DESPUES');
  const fotoBoxH = 280;

  for (const [label, lista] of [['Antes', evidenciasAntes], ['Después', evidenciasDespues]]) {
    grayHeader(MARGIN, CONTENT_W, label);
    ensureSpace(fotoBoxH);
    rect(MARGIN, y - fotoBoxH, CONTENT_W, fotoBoxH, { borderWidth: 0.75 });
    const imgs = (await Promise.all(lista.map(embedEvidenciaImage))).filter(Boolean);
    drawImageGrid(imgs, MARGIN, y - fotoBoxH, CONTENT_W, fotoBoxH);
    y -= fotoBoxH + 4;
  }

  // --- APROBADO POR --------------------------------------------------------
  y -= 4;
  ensureSpace(30 + 3 * 18 + 55);
  hline(MARGIN, y, CONTENT_W, { color: rgb(0, 0, 0), thickness: 1.2 });
  txt('APROBADO POR', MARGIN, y - 13, fontBold, 10, TEXT_DARK, { align: 'center', width: CONTENT_W });
  hline(MARGIN, y - 18, CONTENT_W, { color: rgb(0, 0, 0), thickness: 1.2 });
  y -= 20;

  {
    const colW = CONTENT_W / 3;
    const headerH = 16;
    const nombreH = 16;
    const fechaH = 16;
    const firmaH = 55;
    const totalH = headerH + nombreH + fechaH + firmaH;
    const top = y;

    rect(MARGIN, top - headerH, CONTENT_W, headerH, { fill: BAR_BLUE, border: BAR_BLUE });
    for (let i = 1; i < 3; i++) vline(MARGIN + i * colW, top - totalH, top, { thickness: 0.6 });
    rect(MARGIN, top - totalH, CONTENT_W, totalH, { borderWidth: 0.9 });
    hline(MARGIN, top - headerH, CONTENT_W, { thickness: 0.6 });
    hline(MARGIN, top - headerH - nombreH, CONTENT_W, { thickness: 0.6 });
    hline(MARGIN, top - headerH - nombreH - fechaH, CONTENT_W, { thickness: 0.6 });

    // Las 3 firmas se leen de R2 en paralelo (son independientes entre sí)
    // en vez de una por una — con el correo del protocolo generando el PDF
    // sincrónicamente antes de adjuntarlo, esperar 3 round-trips de red en
    // serie era una de las causas de que el envío se sintiera lento o
    // llegara a timeout.
    const firmaBuffers = await Promise.all(
      ROLES_FIRMA.map(async ({ rol }) => {
        const f = aprobaciones.find((a) => a.rol === rol);
        if (!f?.firma_object_key) return null;
        try {
          return await getObjectBuffer(f.firma_object_key);
        } catch {
          return null;
        }
      })
    );

    for (let i = 0; i < ROLES_FIRMA.length; i++) {
      const { rol, columna } = ROLES_FIRMA[i];
      const f = aprobaciones.find((a) => a.rol === rol) || {};
      const colX = MARGIN + i * colW;

      txt(columna, colX, top - headerH + 5, fontBold, 8, WHITE, { align: 'center', width: colW });
      txt(`Nombre: ${f.nombre || ''}`, colX + 5, top - headerH - 11, fontRegular, 7.5, TEXT_DARK);
      txt(`Fecha: ${fechaCL(f.fecha)}`, colX + 5, top - headerH - nombreH - 11, fontRegular, 7.5, TEXT_DARK);
      txt('Firma', colX + 5, top - headerH - nombreH - fechaH - 10, fontRegular, 7.5, TEXT_MUTED);

      const obj = firmaBuffers[i];
      if (obj) {
        try {
          const img = await embedImage(doc, obj);
          if (!img) continue;
          const availW = colW - 16;
          const availH = firmaH - 16;
          const scale = Math.min(availW / img.width, availH / img.height, 1) || 1;
          const w = img.width * scale;
          const h = img.height * scale;
          page.drawImage(img, { x: colX + (colW - w) / 2, y: top - totalH + (firmaH - h) / 2 - 4, width: w, height: h });
        } catch {
          // sin firma legible — queda el espacio en blanco, igual que el formato físico sin firmar.
        }
      }
    }
    y = top - totalH;
  }

  return Buffer.from(await doc.save());
}
