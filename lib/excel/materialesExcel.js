import * as XLSX from 'xlsx';
import { encontrarColumna, normalizarNumeroComaDecimal } from './excelHeaders';

// Exporta/importa Materiales como .xlsx real (no el HTML-disfrazado-de-.xls
// que usa exportToExcel en lib/helpers.js) — pensado para el ciclo
// "exportar, editar en Excel, volver a importar" que hace sentir a esta
// vista como una planilla nativa. La primera columna siempre es el ID
// interno (UUID): nunca se muestra en la grilla ni se pide editarla, pero
// viaja en el archivo porque es la única forma confiable de saber, al
// reimportar, qué fila de la base corresponde a cada fila del Excel — el
// Código Noatum o el Item Code no sirven para eso (no son únicos/estables
// para este propósito, ver la política de "nunca reutilizar item" en las
// notas de Recepciones).
//
// Exportada (no solo de uso interno) porque ItemsView.jsx la usa para
// distinguir "es un archivo exportado de acá" de "es un Excel externo,
// probar la otra vía" — ver parseMaterialesExternoXlsx más abajo.
export const ID_COL_LABEL = 'ID interno (no editar)';

function escapeExcelHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function cellStyle(key, value) {
  const val = String(value ?? '');
  const base = 'border:1px solid #d9e2ef;padding:8px 10px;text-align:center;font-size:11px;color:#020617;mso-number-format:"\\@";';

  if (key === 'id' || key === 'codigo') return `${base}color:#2563eb;font-family:Consolas,monospace;`;
  if (key === 'descripcion') return `${base}font-weight:500;`;
  if (key === 'stock' || key === 'stockInicial' || key === 'egreso') {
    const num = Number(value || 0);
    if (key === 'stock' && num <= 0) return `${base}background:#fae1e7;color:#e11d48;font-weight:700;`;
    if (key === 'stock' && num <= 5) return `${base}background:#fff2dc;color:#c2410c;font-weight:700;`;
    return `${base}background:#dcfce7;color:#047857;font-weight:700;`;
  }
  if (key === 'estadoStock') {
    if (val === 'Sin stock') return `${base}background:#fae1e7;color:#e11d48;font-weight:700;`;
    if (val === 'Crítico') return `${base}background:#fff2dc;color:#c2410c;font-weight:700;`;
    if (val === 'Disponible') return `${base}background:#dff7ef;color:#059669;font-weight:700;`;
  }
  if (key === 'estado' || key === 'clasificacion') {
    if (val === 'Atrasado') return `${base}background:#fae1e7;color:#e11d48;font-weight:700;`;
    if (val === 'Próximo') return `${base}background:#fff2dc;color:#ea580c;font-weight:700;`;
    if (val === 'En Plazo' || val === 'Requiere preservación') return `${base}background:#dff7ef;color:#059669;font-weight:700;`;
    if (val === 'Sin registro' || val === 'Pendiente') return `${base}background:#dff3ff;color:#0369a1;font-weight:700;`;
    if (val === 'No requiere') return `${base}background:#f1f5f9;color:#475569;font-weight:700;`;
  }
  return base;
}

export function exportMaterialesXlsx({ rows, columns, filename }) {
  const widths = ['40px', ...columns.map((c) => `${c.width || 140}px`)];
  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Materiales</x:Name><x:WorksheetOptions><x:FreezePanes/><x:FrozenNoSplit/><x:SplitHorizontal>1</x:SplitHorizontal><x:TopRowBottomPane>1</x:TopRowBottomPane><x:ActivePane>2</x:ActivePane><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
      <style>
        table { border-collapse: collapse; font-family: "Segoe UI", Arial, sans-serif; }
        th { background:#0f2147; color:#ffffff; border:1px solid #28466f; padding:12px 10px; font-size:11px; font-weight:700; text-align:center; }
        td { border:1px solid #d9e2ef; padding:8px 10px; font-size:11px; text-align:center; }
        .rownum { background:#fbfdff; color:#64748b; font-family:Consolas,monospace; }
      </style>
    </head>
    <body>
      <table>
        <colgroup>${widths.map((width) => `<col style="width:${width}" />`).join('')}</colgroup>
        <tr>
          <th style="background-color:#0b1733;color:#ffffff;border:1px solid #28466f;padding:12px 10px;text-align:center;font-size:11px;font-weight:700;"> </th>
          ${columns.map((col) => `<th style="background-color:#0f2147;color:#ffffff;border:1px solid #28466f;padding:12px 10px;text-align:center;font-size:11px;font-weight:700;">${escapeExcelHtml(col.label)}</th>`).join('')}
        </tr>
        ${rows.map((row, idx) => `
          <tr>
            <td class="rownum">${idx + 1}</td>
            ${columns.map((col) => `<td style="${cellStyle(col.key, row.values[col.key])}">${escapeExcelHtml(row.values[col.key])}</td>`).join('')}
          </tr>
        `).join('')}
      </table>
    </body>
    </html>
  `;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/\.xlsx$/i, '.xls');
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const MAX_IMPORT_SIZE_BYTES = 5 * 1024 * 1024; // 5MB — un Excel de materiales real nunca se acerca a esto

// Lee un .xlsx exportado por exportMaterialesXlsx (o editado a mano
// respetando las mismas columnas) y lo devuelve como [{ id, values: {key:
// valor} }, ...], usando `columns` (mismos key/label que se usaron al
// exportar) para mapear cada encabezado de vuelta a su key interna.
//
// La librería `xlsx` (SheetJS) tiene vulnerabilidades conocidas de
// denegación de servicio/contaminación de prototipo sin parche
// disponible en npm al momento de escribir esto — solo afectan a quien
// importa un archivo manipulado a propósito en SU PROPIO navegador (esto
// corre client-side, nunca en el servidor), pero igual se limita el
// tamaño como defensa extra antes de dejar que la librería lo procese.
export async function parseMaterialesXlsx(file, columns) {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error('El archivo es demasiado grande (máximo 5MB) — no parece un Excel de materiales exportado desde acá.');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
  if (!rows.length) return [];

  // Matching tolerante (sin importar tildes/mayúsculas/espacios de más —
  // ver excelHeaders.js): re-guardar el archivo en Excel o Google Sheets
  // a veces retoca el header cosméticamente, y eso no debería bastar
  // para rechazar un archivo que en el fondo sí es el que se exportó de
  // acá. La columna ID en sí SÍ sigue siendo obligatoria: sin ella no
  // hay forma de saber qué fila de la base corresponde a cada fila del
  // Excel (a diferencia de Recepciones, acá no hay una "primera columna
  // de respaldo" razonable — adivinar mal el ID mezclaría datos de OTRO
  // material).
  const headerRow = rows[0].map((h) => String(h ?? '').trim());
  const idIdx = encontrarColumna(headerRow, ID_COL_LABEL);
  if (idIdx === -1) {
    throw new Error(`El archivo no tiene la columna "${ID_COL_LABEL}" — no se puede saber qué material corresponde a cada fila. Exportá primero desde esta misma vista y editá esa copia.`);
  }
  const colIdxByKey = {};
  for (const col of columns) {
    const idx = encontrarColumna(headerRow, col.label);
    if (idx !== -1) colIdxByKey[col.key] = idx;
  }

  return rows.slice(1)
    .filter((r) => r.some((v) => String(v ?? '').trim() !== ''))
    .map((r) => {
      const id = String(r[idIdx] ?? '').trim();
      const values = {};
      for (const [key, idx] of Object.entries(colIdxByKey)) {
        values[key] = String(r[idx] ?? '').trim();
      }
      return { id, values };
    })
    .filter((r) => r.id);
}

// Segunda vía de import, para un Excel que NO salió de acá (sin la
// columna ID): en vez de rechazarlo, se lee por Código Noatum — si el
// código de una fila ya existe en el inventario, esa fila actualiza ese
// material (mismo criterio que parseMaterialesXlsx); si el código no
// existe, ItemsView.jsx arma una recepción nueva con esas filas y abre
// el mismo formulario de revisión que usa "Importar Excel" en
// Recepciones — nunca se crea un material sin que alguien lo confirme
// a mano, y siempre queda trazado como una recepción real (mismo RPC
// crear_recepcion de siempre), nunca una fila "aparecida de la nada".
const UPSERT_COLUMNS = [
  { key: 'codigo', label: 'Código Noatum', sinonimos: ['codigo', 'code', 'sku', 'item code', 'codigo noatum'] },
  { key: 'descripcion', label: 'Descripción', sinonimos: ['producto', 'detalle', 'material', 'item', 'nombre', 'articulo', 'description'] },
  { key: 'proveedor', label: 'Proveedor', sinonimos: ['supplier', 'vendor'] },
  { key: 'cantidad', label: 'Cantidad', sinonimos: ['qty', 'quantity', 'cant', 'cant.', 'stock'] },
  { key: 'unidad', label: 'Unidad', sinonimos: ['unit', 'um', 'u.m.', 'uom'] },
  { key: 'ubicacion', label: 'Ubicación', sinonimos: ['location', 'posicion'] },
  { key: 'observaciones', label: 'Observaciones', sinonimos: ['observacion', 'notas', 'notes'] },
];

export async function parseMaterialesExternoXlsx(file) {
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
  for (const col of UPSERT_COLUMNS) {
    const idx = encontrarColumna(headerRow, col.label, col.sinonimos);
    if (idx !== -1) idxByKey[col.key] = idx;
  }
  // Igual que en Recepciones: si nada se pareció a "Descripción", se usa
  // la primera columna libre en vez de descartar el archivo entero.
  if (idxByKey.descripcion === undefined) {
    const usados = new Set(Object.values(idxByKey));
    const fallbackIdx = headerRow.findIndex((_, i) => !usados.has(i));
    if (fallbackIdx !== -1) idxByKey.descripcion = fallbackIdx;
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
    .filter((row) => row.descripcion);
}
