// Reordena items según un array de keys guardado. Keys que ya no existen se
// ignoran, items nuevos sin posición guardada van al final en su orden
// original (así un módulo nuevo no desaparece por no estar en el array viejo).
export function reorderByKeys(items, savedOrder) {
  if (!Array.isArray(savedOrder) || savedOrder.length === 0) return items;
  const byKey = new Map(items.map((item) => [item.key, item]));
  const ordered = savedOrder.map((key) => byKey.get(key)).filter(Boolean);
  const orderedKeys = new Set(ordered.map((item) => item.key));
  const resto = items.filter((item) => !orderedKeys.has(item.key));
  return [...ordered, ...resto];
}
