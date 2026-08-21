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
      // 1024 para splash screen y tablets de alta densidad, si no Android estira el de 512 y se ve pixelado
      { src: '/icon-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
      // maskable: Android recorta el ícono a su shape (círculo, squircle, etc), acá hay margen de seguridad
      // para que no corte el logo
      { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon-1024-maskable.png', sizes: '1024x1024', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
