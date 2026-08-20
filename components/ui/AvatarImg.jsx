'use client';

import { useState } from 'react';

// <img> de avatar con fallback automático a lo que se le pase en
// `fallback` — no solo cuando no hay URL guardada (`src` vacío), sino
// también cuando SÍ hay una pero la imagen no llega a cargar. Caso real:
// el avatar se sube a Cloudflare R2 (lib/storage/r2.js), un origen
// aparte que el Service Worker nunca cachea (public/sw.js solo cachea
// el shell same-origin) — sin conexión esa imagen simplemente falla, y
// antes de esto no había ningún <img onError> que lo notara: la persona
// veía un hueco vacío en vez de caer a las iniciales, aunque ya hubiera
// visto esa misma foto cargada minutos antes en la misma sesión.
export default function AvatarImg({ src, fallback, ...imgProps }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return fallback ?? null;
  return <img src={src} {...imgProps} onError={() => setFailed(true)} />;
}
