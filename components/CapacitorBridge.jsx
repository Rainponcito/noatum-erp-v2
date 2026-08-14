'use client';
import { useEffect } from 'react';

// Puente con el shell nativo (ver capacitor.config.ts): esta app sigue
// siendo el mismo código de Next.js de siempre, cargado dentro de un
// WebView — este componente solo se activa cuando ese WebView es el que
// está corriendo (Capacitor.isNativePlatform()). En un navegador normal
// o en la PWA instalada no hace nada, así que es seguro tenerlo montado
// siempre en el layout raíz.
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

      // El splash nativo (config en android/ios) se queda pegado hasta
      // que algo lo saca — esto pasa una vez que React ya montó y la
      // página remota terminó de cargar, para no mostrar un flash de
      // pantalla en blanco antes de tiempo.
      SplashScreen.hide().catch(() => {});

      // Style.Dark = texto/íconos CLAROS en la barra de estado — la app
      // es de tema oscuro, así que la barra de estado tiene que serlo
      // también o el reloj/batería del celular queda invisible.
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: '#0b1122' }).catch(() => {}); // no-op en iOS, solo aplica en Android

      // El botón físico "atrás" de Android no existe en un navegador —
      // sin este listener, Capacitor lo deja en su comportamiento por
      // defecto (cerrar la app de golpe) en vez de navegar hacia atrás
      // dentro de la SPA como espera cualquier usuario de Android.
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
