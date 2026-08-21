// Pide código + hace el insert; reintenta una vez si choca con el índice
// único (23505). Pedir el código y el insert son dos requests separadas, el
// advisory lock de la función no cubre esa ventana, así que puede colisionar
// con otra creación simultánea.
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
