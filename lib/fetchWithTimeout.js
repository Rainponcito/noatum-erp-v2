// fetch() nunca tiene timeout propio — en una red 2G/3G "viva pero
// lenta" (a diferencia de offline real, donde un fetch rechaza rápido
// por error de DNS/conexión) se queda esperando la respuesta el tiempo
// que haga falta, sin límite. Usado en las cargas de arranque (ver
// lib/hooks/useAppData.js y app/page.js): sin esto, una sola llamada
// lenta deja la pantalla de carga pegada indefinidamente aunque ya haya
// datos guardados localmente para mostrar mientras tanto.
export async function fetchWithTimeout(input, options = {}, ms = 10000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}
