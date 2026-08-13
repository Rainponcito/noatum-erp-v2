'use client';
import { useEffect } from 'react';

// Registra el Service Worker (ver public/sw.js) que mantiene viva la
// app cuando el dispositivo pierde conexión o el navegador descarta la
// pestaña — solo en producción, para no interferir con el hot reload
// del servidor de desarrollo.
export default function PWARegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);

  return null;
}
