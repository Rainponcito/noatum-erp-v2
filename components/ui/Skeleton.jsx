import React from 'react';

// Placeholder gris pulsante para listas que están cargando — reemplaza al
// spinner centrado (ese "todo en blanco hasta que termina" se siente a
// web; un placeholder con la silueta del contenido real, tipo Gmail o
// Instagram, se siente a app nativa).
export default function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-md bg-slate-200 dark:bg-slate-800 ${className}`} />;
}
