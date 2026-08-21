import "./globals.css";
import PWARegister from "@/components/PWARegister";
import CapacitorBridge from "@/components/CapacitorBridge";

export const metadata = {
  title: "Noatum ERP | Logística y Preservación",
  description: "Portal operativo para materiales, recepciones, despachos, stock y preservación.",
  icons: {
    icon: "/icon-192.png",
    shortcut: "/icon-192.png",
    // apple-touch-icon sin transparencia a propósito: iOS pinta lo transparente de negro
    apple: "/apple-touch-icon.png",
  },
};

// viewportFit: 'cover' es necesario para que env(safe-area-inset-*) funcione en iPhone real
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
