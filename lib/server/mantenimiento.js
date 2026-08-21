// Se consulta en requireRole() en cada request, así que se cachea a nivel de
// módulo unos segundos para no pegarle a la tabla en cada llamada.
const CACHE_MS = 10_000;
let cache = { at: 0, valor: null };

export async function getMantenimiento(supabase) {
  if (cache.valor && Date.now() - cache.at < CACHE_MS) return cache.valor;
  try {
    const { data, error } = await supabase
      .from('mantenimiento_config')
      .select('activo, mensaje')
      .eq('id', 'global')
      .maybeSingle();
    // si falla la consulta se asume apagado, nunca dejar a todos afuera por un error nuestro
    const valor = (error || !data)
      ? { activo: false, mensaje: null }
      : { activo: !!data.activo, mensaje: data.mensaje || null };
    cache = { at: Date.now(), valor };
    return valor;
  } catch {
    return { activo: false, mensaje: null };
  }
}

// invalida el caché de esta instancia; las demás lo notan solas cuando expire
export function invalidarCacheMantenimiento() {
  cache = { at: 0, valor: null };
}
