const PAGE_SIZE = 1000;

// Supabase Cloud limita cada respuesta de PostgREST a 1000 filas por
// defecto (db-max-rows) — un `.select()` sin paginar se trunca en
// silencio pasado ese umbral: sin error, sin aviso. En `movimientos`
// (la tabla que más rápido crece: una fila por cada entrada/salida)
// eso haría que computeStock() (lib/helpers.js) calculara mal el stock
// de items antiguos apenas la tabla pase de 1000 filas, sin que nada lo
// avise. Este helper trae TODAS las filas iterando en páginas de
// PAGE_SIZE vía `.range()`, para cualquier tabla del sistema sin importar
// cuánto crezca.
//
// `buildQuery` es una función que arma una consulta NUEVA cada vez que
// se llama (select/order/filtros ya aplicados, sin `.range()`) — no se
// puede reutilizar el mismo query builder entre páginas, así que se pide
// como fábrica en vez de como objeto ya construido.
export async function fetchAllRows(buildQuery, { pageSize = PAGE_SIZE } = {}) {
  const all = [];
  let from = 0;
  for (;;) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) throw error;
    all.push(...(data || []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}
