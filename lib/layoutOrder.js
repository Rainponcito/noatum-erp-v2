// Aplica un orden guardado (array de `key`) sobre una lista de items que
// ya tienen su propio orden por defecto (NAV_ITEMS, tiles de Accesos
// Rápidos, etc.). Cualquier `key` guardada que ya no exista en la lista
// actual se ignora (ej. un módulo que se sacó de la app); cualquier item
// nuevo que todavía no tiene una posición guardada (ej. un módulo
// agregado después de la última vez que Soporte ordenó todo) se agrega
// al final, en su orden original — así un despliegue nuevo nunca hace
// desaparecer un módulo por no estar en el array guardado.
export function reorderByKeys(items, savedOrder) {
  if (!Array.isArray(savedOrder) || savedOrder.length === 0) return items;
  const byKey = new Map(items.map((item) => [item.key, item]));
  const ordered = savedOrder.map((key) => byKey.get(key)).filter(Boolean);
  const orderedKeys = new Set(ordered.map((item) => item.key));
  const resto = items.filter((item) => !orderedKeys.has(item.key));
  return [...ordered, ...resto];
}
