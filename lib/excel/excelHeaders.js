// Compara encabezados de Excel "a la que se pueda", no letra por letra —
// un archivo real casi nunca viene con el header EXACTO que espera la
// app (le falta una tilde, viene en mayúsculas, tiene un espacio de más,
// o directamente usa un sinónimo tipo "Producto" en vez de
// "Descripción"). Antes cualquiera de esas diferencias cosméticas hacía
// rechazar el archivo entero — acá se normaliza todo antes de comparar.

// Saca tildes/diacríticos, espacios de más, mayúsculas — así
// "Descripción", "descripcion", "DESCRIPCIÓN " y "Descripcion" (tipeado
// sin tilde) se reconocen como el mismo encabezado.
export function normalizarHeader(h) {
  return String(h ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

// Busca en headerRow el índice de la primera columna cuyo encabezado
// normalizado coincida con `label` o con alguno de `sinonimos` — nunca
// un match exacto de string.
export function encontrarColumna(headerRow, label, sinonimos = []) {
  const candidatos = [label, ...sinonimos].map(normalizarHeader);
  const headerNorm = headerRow.map(normalizarHeader);
  for (const candidato of candidatos) {
    const idx = headerNorm.indexOf(candidato);
    if (idx !== -1) return idx;
  }
  return -1;
}

// "10,5" (coma decimal, formato de Excel en español/europeo) -> "10.5".
// Solo toca el valor cuando tiene ESA forma exacta (dígitos, una sola
// coma, dígitos) — un número con puntos de miles tipo "1.234,5" o ya en
// formato normal "10.5" se deja tal cual, para no adivinar mal un
// formato ambiguo.
export function normalizarNumeroComaDecimal(valor) {
  const v = String(valor ?? '').trim();
  if (/^\d+,\d+$/.test(v)) return v.replace(',', '.');
  return v;
}
