// Estado del modo mantenimiento (tabla mantenimiento_config, fila 'global',
// ver supabase/migrations/2026_modo_mantenimiento.sql). Se consulta desde
// requireRole() en CADA request de gente que no es Soporte, así que se
// cachea unos segundos a nivel de módulo — mismo truco que el barrido de
// soporteTemporal: en una instancia serverless "tibia" evita repetir la
// consulta miles de veces, y el retraso máximo de 10s para que un cambio
// se note es irrelevante para prender/apagar un mantenimiento.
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
    // Tabla todavía no migrada o consulta fallida: se asume apagado — el
    // modo mantenimiento jamás debe dejar a todos afuera por un error
    // propio, solo cuando Soporte lo activó de verdad.
    const valor = (error || !data)
      ? { activo: false, mensaje: null }
      : { activo: !!data.activo, mensaje: data.mensaje || null };
    cache = { at: Date.now(), valor };
    return valor;
  } catch {
    return { activo: false, mensaje: null };
  }
}

// Al guardar un cambio desde el panel de Soporte se invalida el caché de
// ESTA instancia al tiro (otras instancias serverless lo notan solas
// dentro de los 10s del caché).
export function invalidarCacheMantenimiento() {
  cache = { at: 0, valor: null };
}
