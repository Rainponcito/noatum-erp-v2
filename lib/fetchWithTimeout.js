// fetch() no tiene timeout propio — en una red lenta (2G/3G "viva pero
// lenta", distinto de offline real que falla rápido) se queda esperando
// sin límite. Sin esto una sola llamada lenta deja la carga inicial
// pegada aunque ya haya datos locales para mostrar.
export async function fetchWithTimeout(input, options = {}, ms = 10000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}
