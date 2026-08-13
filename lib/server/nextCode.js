// Pide un código a una de las funciones de numeración que rellenan
// huecos (siguiente_codigo_noatum / siguiente_id_movimiento /
// siguiente_id_ejecucion — ver supabase/migrations/2026_numeracion_reutiliza_huecos.sql)
// y reintenta UNA vez si el insert que lo usa choca contra el índice
// único (código 23505 de Postgres) por una colisión rarísima con otra
// creación simultánea. Pedir el código y hacer el insert son dos pasos
// separados (dos requests distintas a Supabase), así que el advisory
// lock que toman esas funciones no alcanza a cubrir todo el intervalo
// entre ambos — este reintento es lo que cierra esa ventana en la
// práctica, sin que la persona vea un error y tenga que reintentar a mano.
export async function crearConCodigo(supabase, rpcName, intentarInsert) {
  const first = await supabase.rpc(rpcName);
  if (first.error) throw new Error(first.error.message);
  let codigo = first.data;
  let result = await intentarInsert(codigo);
  if (result.error?.code === '23505') {
    const retry = await supabase.rpc(rpcName);
    if (retry.error) throw new Error(retry.error.message);
    codigo = retry.data;
    result = await intentarInsert(codigo);
  }
  if (result.error) throw new Error(result.error.message);
  return { codigo, data: result.data };
}
