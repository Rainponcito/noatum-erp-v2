import { useState, useCallback, useRef } from 'react';

// Rumbo de brújula del dispositivo (0=norte, 90=este, 180=sur, 270=oeste,
// en grados, sentido horario) — para el "modo brújula" del Mapa de
// Bodega, que rota el plano según hacia dónde está mirando la persona
// (ver mapNorthBearingDeg en lib/geo/affineTransform.js para cómo se
// combina con la calibración GPS).
//
// iOS exige pedir permiso al sensor de orientación desde un gesto del
// usuario (un tap) — no se puede arrancar solo al cargar la página, por
// eso esto expone `start()` como una función async para llamar recién
// cuando la persona toca el botón de activar, en vez de un useEffect que
// arranca automático.
// Constante de tiempo del filtro de suavizado (ms) — a cuántos milisegundos
// "le pesa" el historial. Usar un peso FIJO por lectura (como antes) hace
// que la fuerza real del suavizado dependa de qué tan seguido dispara el
// sensor: en un giro rápido el sensor manda más lecturas por segundo, así
// que el mismo peso fijo se vuelve un filtro mucho más pesado justo cuando
// hace falta responder rápido — el resultado es que el mapa se atrasa
// durante el giro y después "salta" tratando de alcanzar, y en cambios
// lentos (caminando) el filtro nunca llega a asentarse. Basar el peso en
// el tiempo transcurrido (dt) da la misma velocidad de respuesta real sin
// importar cuántas lecturas manda el sensor por segundo.
const HEADING_TAU_MS = 220;

// Un salto de más de esto en UNA lectura no es un giro real de cabeza/
// cuerpo (eso no cambia tanto en los ~50-100ms entre lecturas del
// sensor) — es casi siempre una racha de ruido del magnetómetro al pasar
// cerca de una estantería, contenedor o portón metálico de la bodega.
// Antes esos saltos entraban derecho al suavizado y lo arrastraban con
// ellos, dando la sensación de que el mapa "se volvía loco" girando en
// cualquier dirección.
const HEADING_JUMP_THRESHOLD_DEG = 55;
// Un salto grande solo se acepta como giro real si 2 lecturas seguidas
// coinciden en la misma dirección nueva — un pico de interferencia
// magnética típicamente dura una sola lectura y la siguiente ya vuelve a
// estar cerca del valor de antes; un giro real de verdad sigue girando.
const HEADING_JUMP_CONFIRM_READINGS = 2;
const HEADING_JUMP_CONFIRM_TOLERANCE_DEG = 25;

export function useDeviceHeading() {
  const [heading, setHeading] = useState(null);
  const smoothedRef = useRef(null);
  const lastTsRef = useRef(null);
  const activeEventRef = useRef(null);
  const pendingJumpRef = useRef(null); // { value, count } — salto grande todavía sin confirmar

  const handleOrientation = useCallback((e) => {
    let h = null;
    if (typeof e.webkitCompassHeading === 'number') {
      // Safari/iOS: ya viene como rumbo de brújula real (0-360, 0=norte),
      // corrige sola la declinación magnética del lugar.
      h = e.webkitCompassHeading;
    } else if (typeof e.alpha === 'number') {
      // Otros navegadores: alpha crece en sentido ANTIHORARIO desde el
      // norte cuando el evento es 'absolute' — si no vino marcado como
      // absoluto no hay garantía real de que esté referenciado al norte
      // magnético (podría ser solo relativo a la orientación inicial del
      // dispositivo), pero es la mejor estimación disponible.
      h = (360 - e.alpha) % 360;
    }
    if (h == null || Number.isNaN(h)) return;

    const now = performance.now();
    const prev = smoothedRef.current;
    const prevTs = lastTsRef.current;

    if (prev == null || prevTs == null) {
      lastTsRef.current = now;
      smoothedRef.current = h;
      setHeading(h);
      return;
    }

    const diff = ((h - prev + 540) % 360) - 180;
    const absDiff = Math.abs(diff);

    if (absDiff > HEADING_JUMP_THRESHOLD_DEG) {
      const pending = pendingJumpRef.current;
      const closeToPending = pending && Math.abs(((h - pending.value + 540) % 360) - 180) < HEADING_JUMP_CONFIRM_TOLERANCE_DEG;
      pendingJumpRef.current = closeToPending ? { value: h, count: pending.count + 1 } : { value: h, count: 1 };
      if (pendingJumpRef.current.count < HEADING_JUMP_CONFIRM_READINGS) return; // todavía no confirmado: se descarta este pico
      pendingJumpRef.current = null; // confirmado por 2 lecturas seguidas — sigue de largo y se aplica
    } else {
      pendingJumpRef.current = null;
    }

    // Suavizado exponencial sobre el ángulo (tomando el camino más
    // corto, para no saltar de 359° a 1° pasando por todo el círculo),
    // con el peso calculado según el tiempo real transcurrido en vez de
    // un peso fijo por lectura (ver comentario de HEADING_TAU_MS). Se
    // ignora un cambio mínimo (<0.4°) para no reenviar un valor
    // "distinto" a cada rato por puro ruido de piso del magnetómetro
    // cuando la persona está quieta.
    lastTsRef.current = now;
    if (absDiff < 0.4) return;
    const dt = Math.min(now - prevTs, 500); // tope: tras una pausa larga (pestaña en segundo plano) no arrastrar un dt gigante
    const alpha = 1 - Math.exp(-dt / HEADING_TAU_MS);
    const next = (prev + diff * alpha + 360) % 360;
    smoothedRef.current = next;
    setHeading(next);
  }, []);

  const start = useCallback(async () => {
    if (typeof window === 'undefined' || !window.DeviceOrientationEvent) {
      return { ok: false, reason: 'Este dispositivo/navegador no tiene sensor de orientación.' };
    }
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          return { ok: false, reason: 'Permiso de orientación/brújula denegado — revisa los permisos del sitio en Ajustes.' };
        }
      } catch {
        return { ok: false, reason: 'No se pudo pedir permiso de orientación.' };
      }
    }
    const eventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(eventName, handleOrientation);
    activeEventRef.current = eventName;
    return { ok: true };
  }, [handleOrientation]);

  const stop = useCallback(() => {
    if (activeEventRef.current) window.removeEventListener(activeEventRef.current, handleOrientation);
    activeEventRef.current = null;
    smoothedRef.current = null;
    lastTsRef.current = null;
    pendingJumpRef.current = null;
    setHeading(null);
  }, [handleOrientation]);

  return { heading, start, stop };
}
