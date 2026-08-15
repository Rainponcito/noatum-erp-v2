const PAGE_SIZE = 1000;
// Cuántas páginas se piden en simultáneo por tanda. Antes se pedía una
// página, se esperaba la respuesta completa, y recién ahí se pedía la
// siguiente — con `movimientos` ya en varios miles de filas eso eran
// más de diez viajes de ida y vuelta a Supabase EN SERIE, uno atrás del
// otro, solo para esta tabla (y se repite en items, recepciones,
// protocolos, etc., cada vez que la app recarga los datos). Range queries
// por offset no dependen unas de otras, así que se piden varias páginas
// a la vez: una tanda de CONCURRENCY páginas tarda lo que tarda la más
// lenta de esa tanda, no la suma de todas.
const CONCURRENCY = 4;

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
export async function fetchAllRows(buildQuery, { pageSize = PAGE_SIZE, concurrency = CONCURRENCY } = {}) {
  const all = [];
  let from = 0;
  for (;;) {
    const starts = Array.from({ length: concurrency }, (_, i) => from + i * pageSize);
    const pages = await Promise.all(starts.map((start) => buildQuery().range(start, start + pageSize - 1)));

    let reachedEnd = false;
    for (const { data, error } of pages) {
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < pageSize) reachedEnd = true;
    }
    if (reachedEnd) break;
    from += concurrency * pageSize;
  }
  return all;
}
