import * as XLSX from 'xlsx';
import { encontrarColumna, normalizarNumeroComaDecimal } from './excelHeaders';

// Importar Despachos desde Excel: cada fila se resuelve contra el
// inventario por Código Noatum y se muestra en una tabla de revisión
// (ImportarDespachosModal) antes de crear nada — nunca se descuenta
// stock a ciegas desde una planilla. La creación en sí reutiliza
// addDespacho (useMovimientos.js) fila por fila, exactamente la misma
// validación de stock/FMR/picking ticket que el formulario manual.
const MAX_IMPORT_SIZE_BYTES = 5 * 1024 * 1024;

// `sinonimos`: ver recepcionesExcel.js — una planilla que no salió de
// acá casi nunca trae el header exacto que se espera.
const COLUMNS = [
  { key: 'codigo', label: 'Código Noatum', sinonimos: ['codigo', 'code', 'sku', 'item code', 'noatum code', 'codigo noatum'] },
  { key: 'cantidad', label: 'Cantidad', sinonimos: ['qty', 'quantity', 'cant', 'cant.'] },
  { key: 'responsable', label: 'Responsable', sinonimos: ['nombre', 'operador', 'encargado'] },
  { key: 'fmr', label: 'FMR' },
  { key: 'pickingTicket', label: 'Picking Ticket', sinonimos: ['picking', 'ticket'] },
  { key: 'observaciones', label: 'Observaciones', sinonimos: ['observacion', 'notas', 'notes', 'comentarios'] },
];

export function downloadDespachoPlantillaXlsx() {
  const headers = COLUMNS.map((c) => c.label);
  const example = ['NOA-000123', '5', 'Juan Pérez', 'FMR-9240', 'PT-8321', 'Ejemplo — reemplazar o borrar esta fila'];
  const ws = XLSX.utils.aoa_to_sheet([headers, example]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Despachos');
  XLSX.writeFile(wb, 'noatum_plantilla_despachos.xlsx');
}

export async function parseDespachosXlsx(file) {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error('El archivo es demasiado grande (máximo 5MB).');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
  if (!rows.length) return [];

  const headerRow = rows[0].map((h) => String(h ?? '').trim());
  const idxByKey = {};
  for (const col of COLUMNS) {
    const idx = encontrarColumna(headerRow, col.label, col.sinonimos);
    if (idx !== -1) idxByKey[col.key] = idx;
  }

  // Igual que en Recepciones: si nada se pareció a "Código Noatum" por
  // nombre, se usa la primera columna libre como último recurso en vez
  // de rechazar el archivo entero. No hay riesgo de descontar stock a
  // ciegas por una mala adivinanza — ImportarDespachosModal muestra cada
  // fila resuelta (o "código no encontrado") ANTES de que exista la
  // opción de confirmar nada.
  if (idxByKey.codigo === undefined) {
    const usados = new Set(Object.values(idxByKey));
    const fallbackIdx = headerRow.findIndex((_, i) => !usados.has(i));
    if (fallbackIdx !== -1) idxByKey.codigo = fallbackIdx;
  }

  return rows.slice(1)
    .filter((r) => r.some((v) => String(v ?? '').trim() !== ''))
    .map((r) => {
      const row = {};
      for (const [key, idx] of Object.entries(idxByKey)) {
        const raw = String(r[idx] ?? '').trim();
        row[key] = key === 'cantidad' ? normalizarNumeroComaDecimal(raw) : raw;
      }
      return row;
    })
    .filter((row) => row.codigo);
}
