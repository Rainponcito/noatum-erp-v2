import "./globals.css";
import PWARegister from "@/components/PWARegister";
import CapacitorBridge from "@/components/CapacitorBridge";

export const metadata = {
  title: "Noatum ERP | Logística y Preservación",
  description: "Portal operativo para materiales, recepciones, despachos, stock y preservación.",
  icons: {
    icon: "/icon-192.png",
    shortcut: "/icon-192.png",
    // apple-touch-icon aparte, sin transparencia: iOS no respeta el canal
    // alfa acá y pinta cualquier zona transparente de negro — por eso el
    // ícono se veía "roto" al agregar la app a la pantalla de inicio,
    // aunque icon-192.png (con transparencia) se viera bien en todos
    // lados donde el navegador SÍ maneja transparencia bien.
    apple: "/apple-touch-icon.png",
  },
};

// `viewportFit: 'cover'` es lo que hace que env(safe-area-inset-*) deje
// de valer 0 en un iPhone real — sin esto, todo el padding de safe-area
// ya escrito en el código (BottomNavBar, Modal) no tenía ningún efecto.
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body>
        <PWARegister />
        <CapacitorBridge />
        {children}
      </body>
    </html>
  );
}
