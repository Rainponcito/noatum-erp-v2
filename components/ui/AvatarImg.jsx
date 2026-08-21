'use client';

import { useState } from 'react';

// cae a `fallback` si no hay src O si la imagen falla al cargar (no solo
// cuando falta la URL). El avatar vive en R2, origen que el SW no cachea,
// así que sin conexión la carga falla y sin esto quedaba un hueco vacío
export default function AvatarImg({ src, fallback, ...imgProps }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return fallback ?? null;
  return <img src={src} {...imgProps} onError={() => setFailed(true)} />;
}
