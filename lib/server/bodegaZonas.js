import { WAREHOUSE_ZONES } from '@/lib/warehouseZones';

// Zonas/patios vigentes server-side, para validar destino en cambios de
// ubicación. Si la tabla viene vacía (migración no corrida) cae a
// WAREHOUSE_ZONES como semilla.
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
