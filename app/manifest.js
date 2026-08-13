export default function manifest() {
  return {
    name: 'Noatum ERP',
    short_name: 'Noatum ERP',
    description: 'Portal operativo para materiales, recepciones, despachos, stock y preservación.',
    start_url: '/',
    display: 'standalone',
    background_color: '#020617',
    theme_color: '#020617',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // 1024: para la splash screen y tablets de alta densidad — sin un
      // ícono de mayor resolución, Android estira el de 512 y se ve
      // borroso/pixelado en pantallas grandes.
      { src: '/icon-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
      // Android recorta el ícono a su "adaptive icon shape" (círculo,
      // squircle, etc. según el fabricante) — sin una versión "maskable"
      // con margen de seguridad, ese recorte cae directo sobre el logo a
      // borde a borde y corta puntas del diseño. Esta versión deja el
      // logo con margen de seguridad, centrado, para que sobreviva
      // cualquier forma de recorte.
      { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon-1024-maskable.png', sizes: '1024x1024', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
