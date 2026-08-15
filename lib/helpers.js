import { FRECUENCIAS, DIAS_POR_VENCER } from './constants';


export function normalizeIdentifier(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*/g, '-');
}

// Normaliza texto para búsquedas tolerantes: ignora mayúsculas/minúsculas,
// acentos y espacios. Se usa en los buscadores de materiales (ItemPicker,
// Preservación) para que "NTM-000005", "ntm 000005" o "Rodamiento Válvula"
// / "rodamiento valvula" encuentren el mismo resultado.
export function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // quita acentos/diacríticos
    .toLowerCase()
    .replace(/[\s-]+/g, ''); // quita espacios y guiones (ej. "NTM-000005" === "ntm 000005")
}

// true si `haystack` contiene `needle` una vez normalizados ambos.
export function fuzzyIncludes(haystack, needle) {
  if (!needle) return true;
  return normalizeSearchText(haystack).includes(normalizeSearchText(needle));
}

export function displayNoatumCode(item) {
  if (item?.codigoNoatum) return item.codigoNoatum;
  if (item?.noatumCode) return item.noatumCode;
  
  const idStr = String(item?.id || '');
  if (idStr && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idStr)) {
    return idStr;
  }
  
  return '—';
}

export function parseISO(s) {
  if (!s) return null;
  const parts = s.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISO(date) {
  return date.toISOString().slice(0, 10);
}

export function addDaysISO(s, days) {
  const d = parseISO(s);
  if (!d) return null;
  d.setUTCDate(d.getUTCDate() + Number(days));
  return toISO(d);
}

export function diffDaysISO(a, b) {
  const da = parseISO(a), db = parseISO(b);
  if (!da || !db) return null;
  return Math.round((da - db) / 86400000);
}

export function todayISO() {
  const now = new Date();
  return toISO(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

const BODEGA_TZ = 'America/Santiago';

// Fecha y hora "reales" (hora de Chile) de un movimiento, sin importar en
// qué zona horaria corra el servidor. Los endpoints corren en funciones
// de Vercel, que por defecto usan UTC — `new Date().toTimeString()` ahí
// devuelve la hora UTC, adelantada 3-4 horas respecto a la hora real de
// la bodega, y `new Date().toISOString().slice(0,10)` puede devolver
// directamente el DÍA SIGUIENTE a partir de las ~21:00 hora Chile (ese
// horario ya cruzó la medianoche en UTC). Usar esto en vez de esas dos
// llamadas en cualquier endpoint que registre cuándo pasó un movimiento.
export function nowChile(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BODEGA_TZ,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(date).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
  return { fecha: `${parts.year}-${parts.month}-${parts.day}`, hora: `${parts.hour}:${parts.minute}:${parts.second}` };
}

// "hace 3 min" / "hace 2 h" / "hace 5 d" — usado por las pantallas de
// Sesiones (Perfil propio y Administración de usuarios).
export function timeAgo(iso) {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `hace ${hr} h`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `hace ${days} d`;
  return new Date(iso).toLocaleDateString('es-CL');
}

export function formatDisplay(s) {
  if (!s) return '—';
  const [y, m, d] = s.split('-');
  return `${d}-${m}-${y}`;
}

export function formatDias(dias) {
  if (dias === null || dias === undefined) return '—';
  if (dias < 0) return `${Math.abs(dias)}d de atraso`;
  if (dias === 0) return 'Hoy';
  return `en ${dias}d`;
}

export const diasDeFrecuencia = (nombre) =>
  FRECUENCIAS.find((f) => f.nombre === nombre)?.dias ?? 30;

export function computeStock(itemId, movimientos) {
  let entradas = 0, salidas = 0;
  // Defensa en profundidad: un movimiento nunca debería repetirse (id es
  // primary key), pero si algo lo duplica en memoria (ej. una condición de
  // carrera entre una actualización optimista y un evento de Realtime)
  // esto evita contarlo dos veces en el stock.
  const seen = new Set();
  for (const m of movimientos) {
    if (m.itemId !== itemId) continue;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    if (m.tipo === 'Entrada') entradas += Number(m.cantidad);
    else salidas += Number(m.cantidad);
  }
  return { entradas, salidas, actual: entradas - salidas };
}

// Misma cuenta que computeStock, pero para TODOS los materiales de una
// sola pasada — usar esto (no computeStock en un loop) en cualquier
// lugar que calcule el stock de una lista completa de materiales.
// Llamar a computeStock(item.id, movimientos) una vez POR CADA material
// de la lista recorre movimientos entero cada vez — con miles de
// materiales y miles de movimientos (ej. después de una migración
// masiva) eso es un producto de ambos tamaños, no una suma, y es lo que
// dejaba la pantalla de Materiales/Dashboard prácticamente colgada.
// Acá se recorren los movimientos una única vez y se arma un mapa
// itemId -> stock, sea cual sea la cantidad de materiales.
export function computeStockMap(movimientos) {
  const map = new Map();
  const seen = new Set();
  for (const m of movimientos) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    let entry = map.get(m.itemId);
    if (!entry) {
      entry = { entradas: 0, salidas: 0 };
      map.set(m.itemId, entry);
    }
    if (m.tipo === 'Entrada') entry.entradas += Number(m.cantidad);
    else entry.salidas += Number(m.cantidad);
  }
  for (const entry of map.values()) entry.actual = entry.entradas - entry.salidas;
  return map;
}

export function computeEstadoStock(stockActual, entradasTotal) {
  if (stockActual <= 0) return 'Sin stock';
  if (entradasTotal > 0 && stockActual / entradasTotal <= 0.2) return 'Crítico';
  return 'Disponible';
}

export function enrichMovimientosConStock(movimientos) {
  const sorted = [...movimientos].sort((a, b) => a.fechaHora.localeCompare(b.fechaHora));
  const runningStock = {};
  const transitions = {};
  const seen = new Set(); // misma defensa que computeStock — ver comentario ahí.
  for (const m of sorted) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    const prev = runningStock[m.itemId] || 0;
    const qty = Number(m.cantidad || 0);
    const curr = m.tipo === 'Entrada' ? prev + qty : prev - qty;
    runningStock[m.itemId] = curr;
    transitions[m.id] = {
      stockAnterior: prev,
      stockResultante: curr
    };
  }
  return transitions;
}

export function computeItemStatus(item, execsForItem, today) {
  if (String(item.estado || '').toUpperCase() === 'ENTREGADO') {
    const fechaUltimo = execsForItem.length
      ? execsForItem.reduce((max, e) => (e.fecha > max ? e.fecha : max), execsForItem[0].fecha)
      : null;
    return { fechaUltimo, fechaProxima: null, dias: null, estado: 'Entregado' };
  }
  if (!item.tipoResguardo || item.frecuencia === 'NO APLICA') {
    return { fechaUltimo: null, fechaProxima: null, dias: null, estado: 'No aplica' };
  }
  if (!execsForItem.length) {
    return { fechaUltimo: null, fechaProxima: null, dias: null, estado: 'Sin registro' };
  }
  const fechaUltimo = execsForItem.reduce((max, e) => (e.fecha > max ? e.fecha : max), execsForItem[0].fecha);
  const fechaProxima = addDaysISO(fechaUltimo, diasDeFrecuencia(item.frecuencia));
  const dias = diffDaysISO(fechaProxima, today);
  const estado = dias < 0 ? 'Atrasado' : dias <= DIAS_POR_VENCER ? 'Próximo' : 'En Plazo';
  return { fechaUltimo, fechaProxima, dias, estado };
}

export function nextSeq(list, prefix) {
  let max = 0;
  for (const it of list) {
    const m = /(\d+)$/.exec(it.id || '');
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
}

export function nextCodigoNoatum(items) {
  let max = 0;
  for (const it of items) {
    const m = /^NTM-(\d{6})$/.exec(it.codigoNoatum || '');
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `NTM-${String(max + 1).padStart(6, '0')}`;
}

export function exportToExcel(data, filename, headers) {
  const dateStr = new Date().toLocaleDateString();
  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <!--[if gte mso 9]>
      <xml>
        <x:ExcelWorkbook>
          <x:ExcelWorksheets>
            <x:ExcelWorksheet>
              <x:Name>Noatum ERP Report</x:Name>
              <x:WorksheetOptions>
                <x:DisplayGridlines/>
              </x:WorksheetOptions>
            </x:ExcelWorksheet>
          </x:ExcelWorksheets>
        </x:ExcelWorkbook>
      </xml>
      <![endif]-->
      <style>
        table { border-collapse: collapse; font-family: 'Segoe UI', Arial, sans-serif; margin: 10px; }
        th { background-color: #0f2147; color: #ffffff; font-weight: bold; border: 1px solid #28466f; padding: 10px 12px; text-align: center; font-size: 12px; }
        td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: center; font-size: 11px; color: #334155; }
        .title-td { font-size: 16px; font-weight: bold; color: #0f172a; border: none; padding-bottom: 2px; }
        .subtitle-td { font-size: 11px; color: #64748b; border: none; padding-bottom: 15px; }
      </style>
    </head>
    <body>
      <table>
        <tr>
          <td colspan="${headers.length}" class="title-td" style="font-size: 16px; font-weight: bold; color: #0f172a; border: none;">NOATUM LOGISTICS - ERP PORTAL</td>
        </tr>
        <tr>
          <td colspan="${headers.length}" class="subtitle-td" style="font-size: 11px; color: #64748b; border: none; padding-bottom: 15px;">Reporte Generado el: ${dateStr}</td>
        </tr>
        <tr>
          ${headers.map(h => `<th style="background-color: #0f2147; color: #ffffff; font-weight: bold; border: 1px solid #28466f; padding: 10px 12px; text-align: center;">${h}</th>`).join('')}
        </tr>
        ${data.map(row => `
          <tr>
            ${row.map(val => {
    let styleStr = 'border: 1px solid #cbd5e1; padding: 8px 10px; text-align: center; font-size: 11px; color: #334155;';
    let valStr = String(val ?? '');

    if (valStr === 'Activo' || valStr === 'En Plazo' || valStr === 'Sin conexión') {
      styleStr += 'background-color: #d1fae5; color: #065f46; font-weight: bold; text-align: center;';
    } else if (valStr === 'Atrasado' || valStr === 'Crítico') {
      styleStr += 'background-color: #fee2e2; color: #991b1b; font-weight: bold; text-align: center;';
    } else if (valStr === 'Próximo') {
      styleStr += 'background-color: #fef3c7; color: #92400e; font-weight: bold; text-align: center;';
    }

    if (typeof val === 'number' || (!isNaN(val) && val !== '' && !valStr.startsWith('0') && valStr.match(/^\d+$/))) {
      styleStr += 'font-family: "Consolas", monospace;';
    }

    return `<td style="${styleStr}">${valStr}</td>`;
  }).join('')}
          </tr>
        `).join('')}
      </table>
    </body>
    </html>
  `;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  const xlsFilename = filename.replace(/\.csv$/, '.xls');
  link.setAttribute("download", xlsFilename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
