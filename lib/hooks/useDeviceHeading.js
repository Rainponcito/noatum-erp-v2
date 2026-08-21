import { useState, useCallback, useRef } from 'react';

// Rumbo de brújula (0=norte, 90=este... grados, horario) para el modo
// brújula del Mapa de Bodega. Ver mapNorthBearingDeg en affineTransform.js.
//
// start() es async a propósito: iOS exige pedir permiso del sensor desde un
// gesto del usuario, no puede arrancar solo en un useEffect.

// Peso del suavizado basado en dt (no en un peso fijo por lectura), para que
// la velocidad de respuesta no dependa de cuántas lecturas manda el sensor
// por segundo. Con peso fijo, un giro rápido (más lecturas/seg) se filtraba
// de más y el mapa se atrasaba.
const HEADING_TAU_MS = 220;

// saltos >55° en una sola lectura son casi siempre ruido de magnetómetro
// (estantería, contenedor, portón metálico), no un giro real
const HEADING_JUMP_THRESHOLD_DEG = 55;
// se acepta un salto grande solo si 2 lecturas seguidas confirman la misma dirección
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
      // Safari/iOS: ya viene corregido por declinación magnética
      h = e.webkitCompassHeading;
    } else if (typeof e.alpha === 'number') {
      // alpha crece antihorario desde el norte en eventos 'absolute'; si no vino
      // marcado como absoluto puede ser solo relativo, pero es lo que hay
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

    // suavizado exponencial, camino más corto (no cruza 359->1 por todo el círculo)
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
