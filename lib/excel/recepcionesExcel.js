import * as XLSX from 'xlsx';
import { encontrarColumna, normalizarNumeroComaDecimal } from './excelHeaders';

// Importar líneas de Recepción desde Excel: en vez de tipear material por
// material en "Recepción múltiple", se sube una planilla y cada fila se
// convierte en una línea pre-cargada en NuevaRecepcionModal — el usuario
// revisa/completa ahí antes de guardar (mismo RPC crear_recepcion de
// siempre, cero código nuevo de creación). Solo cubre líneas "por
// cantidad" (tipoControl='cantidad'): materiales con seguimiento
// individual (tag/itemCode por unidad) se agregan a mano después de
// importar, una planilla no alcanza a describir eso con seguridad.
const MAX_IMPORT_SIZE_BYTES = 5 * 1024 * 1024;

// `sinonimos` cubre los nombres de columna más comunes en planillas que
// NO salieron de acá (listas de proveedores, inventarios de otro
// sistema, etc.) — el archivo casi nunca trae el header exacto que
// espera la app, y antes cualquier diferencia (con o sin tilde,
// mayúsculas, "Producto" en vez de "Descripción") rechazaba el import
// entero. Ver encontrarColumna en excelHeaders.js para cómo se comparan.
const COLUMNS = [
  { key: 'descripcion', label: 'Descripción', sinonimos: ['producto', 'detalle', 'material', 'item', 'nombre', 'articulo', 'description', 'concepto'] },
  { key: 'proveedor', label: 'Proveedor', sinonimos: ['supplier', 'vendor'] },
  { key: 'tag', label: 'Tag', sinonimos: ['etiqueta'] },
  { key: 'itemCode', label: 'Item Code', sinonimos: ['codigo item', 'code', 'sku', 'codigo'] },
  { key: 'cantidad', label: 'Cantidad', sinonimos: ['qty', 'quantity', 'cant', 'cant.'] },
  { key: 'unidad', label: 'Unidad', sinonimos: ['unit', 'um', 'u.m.', 'uom', 'unidad de medida'] },
  { key: 'ubicacion', label: 'Ubicación', sinonimos: ['location', 'posicion', 'ubicacion bodega'] },
  { key: 'custodia', label: 'Custodia', sinonimos: ['responsable', 'custody'] },
  { key: 'observaciones', label: 'Observaciones', sinonimos: ['observacion', 'notas', 'notes', 'comentarios'] },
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
  if (!rows.length) return [];

  const headerRow = rows[0].map((h) => String(h ?? '').trim());
  const idxByKey = {};
  for (const col of COLUMNS) {
    const idx = encontrarColumna(headerRow, col.label, col.sinonimos);
    if (idx !== -1) idxByKey[col.key] = idx;
  }

  // Ninguna columna se pareció a "Descripción" por nombre — en vez de
  // rechazar el archivo entero, se usa la primera columna que no haya
  // quedado ya asignada a otro campo conocido (en casi cualquier
  // planilla real, el nombre del producto es la primera columna). El
  // usuario revisa cada línea en el modal antes de guardar nada, así
  // que una adivinanza equivocada acá se corrige a mano ahí — nunca
  // llega a la base de datos sin que alguien la haya visto primero.
  if (idxByKey.descripcion === undefined) {
    const usados = new Set(Object.values(idxByKey));
    const fallbackIdx = headerRow.findIndex((_, i) => !usados.has(i));
    if (fallbackIdx !== -1) idxByKey.descripcion = fallbackIdx;
  }

  return rows.slice(1)
    .filter((r) => r.some((v) => String(v ?? '').trim() !== ''))
    .map((r) => {
      const linea = { tipoControl: 'cantidad', unidad: 'UN' };
      for (const [key, idx] of Object.entries(idxByKey)) {
        const raw = String(r[idx] ?? '').trim();
        const val = key === 'cantidad' ? normalizarNumeroComaDecimal(raw) : raw;
        if (val) linea[key] = key === 'cantidad' ? val : val.toUpperCase();
      }
      return linea;
    })
    .filter((linea) => linea.descripcion);
}
