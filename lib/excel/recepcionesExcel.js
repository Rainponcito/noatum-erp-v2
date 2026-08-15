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
  { key: 'requierePreservacion', label: 'Requiere Preservación' },
];

// Traduce el texto libre de la columna opcional "Requiere Preservación" al
// mismo valor interno que usan los botones del formulario (ver
// NuevaRecepcionModal.jsx) — SI/NO/CONTROL DE INVENTARIO/PENDIENTE, en
// cualquier mayúscula/minúscula. Cualquier otra cosa (o la columna vacía)
// se ignora y queda sin responder, igual que si no viniera en el archivo —
// mejor eso que adivinar mal una clasificación real.
function normalizarRequierePreservacion(valor) {
  const v = String(valor ?? '').trim().toUpperCase();
  if (v === 'SI' || v === 'SÍ') return true;
  if (v === 'NO') return false;
  if (v === 'CONTROL DE INVENTARIO' || v === 'CONTROL_INVENTARIO') return 'CONTROL_INVENTARIO';
  if (v === 'PENDIENTE') return 'PENDIENTE';
  return undefined;
}

export function downloadRecepcionPlantillaXlsx() {
  const headers = COLUMNS.map((c) => c.label);
  const example = ['Válvula de bola 2"', 'Proveedor Ejemplo SpA', '', '', '10', 'UN', 'P1-A', '', 'Ejemplo — reemplazar o borrar esta fila'];
  const ws = XLSX.utils.aoa_to_sheet([headers, example]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Recepción');
  XLSX.writeFile(wb, 'noatum_plantilla_recepcion.xlsx');
}

function leerFilasXlsx(rowsRaw) {
  return rowsRaw.slice(1).filter((r) => r.some((v) => String(v ?? '').trim() !== ''));
}

function construirLinea(r, idxByKey) {
  const linea = { tipoControl: 'cantidad', unidad: 'UN' };
  for (const [key, idx] of Object.entries(idxByKey)) {
    const val = String(r[idx] ?? '').trim();
    if (!val) continue;
    if (key === 'cantidad') linea[key] = val;
    else if (key === 'requierePreservacion') {
      const normalizado = normalizarRequierePreservacion(val);
      if (normalizado !== undefined) linea[key] = normalizado;
    } else linea[key] = val.toUpperCase();
  }
  return linea;
}

async function leerWorkbook(file) {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error('El archivo es demasiado grande (máximo 5MB).');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
}

function mapaColumnas(headerRow) {
  const idxByKey = {};
  for (const col of COLUMNS) {
    const idx = headerRow.indexOf(col.label);
    if (idx !== -1) idxByKey[col.key] = idx;
  }
  return idxByKey;
}

export async function parseRecepcionLineasXlsx(file) {
  const rowsRaw = await leerWorkbook(file);
  if (!rowsRaw.length) return { header: undefined, lineas: [] };

  const headerRow = rowsRaw[0].map((h) => String(h ?? '').trim());
  const idxByKey = mapaColumnas(headerRow);
  if (idxByKey.descripcion === undefined) {
    throw new Error('El archivo no tiene la columna "Descripción" — descargá la plantilla y completá los datos ahí.');
  }

  const filas = leerFilasXlsx(rowsRaw);
  const lineas = filas.map((r) => construirLinea(r, idxByKey)).filter((linea) => linea.descripcion);

  // Columnas opcionales de encabezado: una planilla importada representa
  // UNA sola recepción (todas sus filas llegaron con la misma guía/fecha),
  // así que si están presentes se precargan esos campos del encabezado en
  // NuevaRecepcionModal en vez de tipearlos a mano después de importar.
  // "GD" es el alias de "Guía" que usa la planilla vieja de bodega (Guía
  // de Despacho). "Fecha" solo la respeta el formulario si quien importa
  // es Soporte (ver NuevaRecepcionModal.jsx) — para cualquier otro rol el
  // valor simplemente se ignora, igual que si no viniera en el archivo.
  const primerValor = (labels) => {
    const idx = labels.map((l) => headerRow.indexOf(l)).find((i) => i !== -1);
    if (idx === undefined) return undefined;
    const fila = filas.find((r) => String(r[idx] ?? '').trim() !== '');
    return fila ? String(fila[idx]).trim() : undefined;
  };
  const guia = primerValor(['Guía', 'GD']);
  const fecha = primerValor(['Fecha', 'Fecha Recepción']);

  const header = (guia || fecha) ? { ...(guia && { guia }), ...(fecha && { fecha }) } : undefined;
  return { header, lineas };
}

// Importar VARIAS recepciones de una sola vez (una planilla maestra con
// todas las líneas de todas las guías juntas) — pensado para cargar
// historial real por lote (ej. 180 materiales de Leach Pad repartidos en
// 30 guías distintas) sin tener que exportar/subir un archivo por cada
// una. Agrupa las filas por "Guía"/"GD" — cada grupo se convierte después
// en una llamada normal a POST /api/recepciones (mismo RPC crear_recepcion
// de siempre, sin código nuevo de creación), una por una, para que una
// guía con datos malos no arrastre a las demás.
export async function parseRecepcionLoteXlsx(file) {
  const rowsRaw = await leerWorkbook(file);
  if (!rowsRaw.length) return [];

  const headerRow = rowsRaw[0].map((h) => String(h ?? '').trim());
  const idxByKey = mapaColumnas(headerRow);
  if (idxByKey.descripcion === undefined) {
    throw new Error('El archivo no tiene la columna "Descripción" — descargá la plantilla y completá los datos ahí.');
  }
  const idxGuia = headerRow.indexOf('Guía') !== -1 ? headerRow.indexOf('Guía') : headerRow.indexOf('GD');
  if (idxGuia === -1) {
    throw new Error('El archivo no tiene la columna "Guía" (o "GD") — hace falta para saber qué líneas van en cada recepción.');
  }
  const idxFecha = headerRow.indexOf('Fecha') !== -1 ? headerRow.indexOf('Fecha') : headerRow.indexOf('Fecha Recepción');

  const filas = leerFilasXlsx(rowsRaw);
  const grupos = new Map(); // guía -> { header, lineas }
  for (const r of filas) {
    const guia = String(r[idxGuia] ?? '').trim();
    if (!guia) continue;
    const linea = construirLinea(r, idxByKey);
    if (!linea.descripcion) continue;
    if (!grupos.has(guia)) {
      const fecha = idxFecha !== -1 ? String(r[idxFecha] ?? '').trim() : '';
      grupos.set(guia, { header: { guia, ...(fecha && { fecha }) }, lineas: [] });
    }
    grupos.get(guia).lineas.push(linea);
  }
  return Array.from(grupos.values());
}
