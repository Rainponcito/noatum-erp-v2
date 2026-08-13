import { WAREHOUSE_ZONES } from '@/lib/warehouseZones';

// Lee la lista VIGENTE de patios/zonas server-side — usada por
// /api/cambios-ubicacion para validar una ubicación de destino contra
// los mismos patios que el admin ve y edita en el Mapa de Bodega (que
// pueden haber sido creados/renombrados/borrados en cualquier momento,
// ya no es la lista fija de WAREHOUSE_ZONES). Si la tabla está vacía
// (recién clonado el repo, migración sin correr todavía) cae en la
// semilla hardcodeada — mismo respaldo silencioso que ya usa el resto
// del Mapa de Bodega (GPS refs, patios trazados, etc.).
export async function getEffectiveZonesServer(supabase) {
  const { data, error } = await supabase.from('bodega_zonas').select('*').order('zone_key', { ascending: true });
  if (error || !Array.isArray(data) || data.length === 0) {
    return WAREHOUSE_ZONES.filter((z) => z.points);
  }
  return data.map((row) => ({
    key: row.zone_key,
    label: row.label,
    descripcion: row.descripcion,
    group: row.group_key,
    kind: row.kind,
    points: row.puntos,
  }));
}
