const PAGE_SIZE = 1000;

// PostgREST corta cada respuesta en 1000 filas sin avisar. Si movimientos pasa
// de 1000 filas, computeStock() en lib/helpers.js empieza a calcular mal sin que
// nada lo note. Esto pagina con .range() hasta traer todo.
//
// buildQuery es una fábrica (no un query ya armado) porque el builder de
// supabase-js no se puede reusar entre páginas.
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
