import * as XLSX from 'xlsx';

// Importar líneas de Recepción desde Excel: en vez de tipear material por
// material en "Recepción múltiple", se sube una planilla y cada fila se
// convierte en una línea pre-cargada en NuevaRecepcionModal — el usuario
// revisa/completa ahí antes de guardar (mismo RPC crear_recepcion de
// siempre, cero código nuevo de creación). Solo cubre líneas "por
// cantidad" (tipoControl='cantidad'): materiales con seguimiento
// individual (tag/itemCode por unidad) se agregan a mano después de
// importar, una planilla no alcanza a describir eso con seguridad.
const MAX_IMPORT_SIZE_BYTES = 5 * 1024 * 1024;

const COLUMNS = [
  { key: 'descripcion', label: 'Descripción', required: true },
  { key: 'proveedor', label: 'Proveedor' },
  { key: 'tag', label: 'Tag' },
  { key: 'itemCode', label: 'Item Code' },
  { key: 'cantidad', label: 'Cantidad', required: true },
  { key: 'unidad', label: 'Unidad' },
  { key: 'ubicacion', label: 'Ubicación' },
  { key: 'custodia', label: 'Custodia' },
  { key: 'observaciones', label: 'Observaciones' },
];

export function downloadRecepcionPlantillaXlsx() {
  const headers = COLUMNS.map((c) => c.label);
  const example = ['Válvula de bola 2"', 'Proveedor Ejemplo SpA', '', '', '10', 'UN', 'P1-A', '', 'Ejemplo — reemplazar o borrar esta fila'];
  const ws = XLSX.utils.aoa_to_sheet([headers, example]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Recepción');
  XLSX.writeFile(wb, 'noatum_plantilla_recepcion.xlsx');
}

export async function parseRecepcionLineasXlsx(file) {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error('El archivo es demasiado grande (máximo 5MB).');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
  if (!rows.length) return { header: undefined, lineas: [] };

  const headerRow = rows[0].map((h) => String(h ?? '').trim());
  const idxByKey = {};
  for (const col of COLUMNS) {
    const idx = headerRow.indexOf(col.label);
    if (idx !== -1) idxByKey[col.key] = idx;
  }
  if (idxByKey.descripcion === undefined) {
    throw new Error('El archivo no tiene la columna "Descripción" — descargá la plantilla y completá los datos ahí.');
  }

  const lineas = rows.slice(1)
    .filter((r) => r.some((v) => String(v ?? '').trim() !== ''))
    .map((r) => {
      const linea = { tipoControl: 'cantidad', unidad: 'UN' };
      for (const [key, idx] of Object.entries(idxByKey)) {
        const val = String(r[idx] ?? '').trim();
        if (val) linea[key] = key === 'cantidad' ? val : val.toUpperCase();
      }
      return linea;
    })
    .filter((linea) => linea.descripcion);

  // Columna opcional "Guía" (o "GD" — así la llama la planilla vieja de
  // bodega, "Guía de Despacho"): una planilla importada representa UNA
  // sola recepción (todas sus filas llegaron con la misma guía), así que
  // si la columna está presente se precarga el N° de Guía del encabezado
  // en NuevaRecepcionModal en vez de que alguien tenga que tipearlo a mano
  // después de importar — mismo dato, un solo lugar para no repetirlo.
  const idxGuia = headerRow.indexOf('Guía') !== -1 ? headerRow.indexOf('Guía') : headerRow.indexOf('GD');
  let guia;
  if (idxGuia !== -1) {
    const fila = rows.slice(1).find((r) => String(r[idxGuia] ?? '').trim() !== '');
    if (fila) guia = String(fila[idxGuia]).trim();
  }

  return { header: guia ? { guia } : undefined, lineas };
}
