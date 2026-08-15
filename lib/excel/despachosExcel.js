import * as XLSX from 'xlsx';

// Importar Despachos desde Excel: cada fila se resuelve contra el
// inventario por Código Noatum y se muestra en una tabla de revisión
// (ImportarDespachosModal) antes de crear nada — nunca se descuenta
// stock a ciegas desde una planilla. La creación en sí reutiliza
// addDespacho (useMovimientos.js) fila por fila, exactamente la misma
// validación de stock/FMR/picking ticket que el formulario manual.
const MAX_IMPORT_SIZE_BYTES = 5 * 1024 * 1024;

const COLUMNS = [
  { key: 'codigo', label: 'Código Noatum', required: true },
  { key: 'cantidad', label: 'Cantidad', required: true },
  { key: 'responsable', label: 'Responsable', required: true },
  { key: 'fmr', label: 'FMR' },
  { key: 'pickingTicket', label: 'Picking Ticket' },
  { key: 'observaciones', label: 'Observaciones' },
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
    const idx = headerRow.indexOf(col.label);
    if (idx !== -1) idxByKey[col.key] = idx;
  }
  if (idxByKey.codigo === undefined) {
    throw new Error('El archivo no tiene la columna "Código Noatum" — descargá la plantilla y completá los datos ahí.');
  }

  return rows.slice(1)
    .filter((r) => r.some((v) => String(v ?? '').trim() !== ''))
    .map((r) => {
      const row = {};
      for (const [key, idx] of Object.entries(idxByKey)) {
        row[key] = String(r[idx] ?? '').trim();
      }
      return row;
    })
    .filter((row) => row.codigo);
}
