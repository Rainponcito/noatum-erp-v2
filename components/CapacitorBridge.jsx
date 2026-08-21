'use client';
import { useEffect } from 'react';

// puente con el shell nativo (capacitor.config.ts). Solo hace algo dentro del WebView de Capacitor,
// en navegador normal o PWA es un no-op — seguro tenerlo siempre montado
export default function CapacitorBridge() {
  useEffect(() => {
    let cleanup = () => {};
    (async () => {
      const { Capacitor } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return;

      const [{ SplashScreen }, { StatusBar, Style }, { App }] = await Promise.all([
        import('@capacitor/splash-screen'),
        import('@capacitor/status-bar'),
        import('@capacitor/app'),
      ]);

      // el splash nativo se queda pegado hasta que alguien lo saca; se hace acá para no flashear blanco antes de tiempo
      SplashScreen.hide().catch(() => {});

      // Style.Dark = íconos claros en la barra de estado, necesario porque la app es de tema oscuro
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: '#0b1122' }).catch(() => {}); // no-op en iOS, solo aplica en Android

      // sin este listener el botón atrás de Android cierra la app en vez de navegar dentro de la SPA
      const backListener = await App.addListener('backButton', ({ canGoBack }) => {
        if (canGoBack) window.history.back();
        else App.exitApp();
      });
      cleanup = () => backListener.remove();
    })();
    return () => cleanup();
  }, []);

  return null;
}
