import React from 'react';

// Placeholder gris pulsante para listas cargando, en vez de un spinner centrado.
export default function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-md bg-slate-200 dark:bg-slate-800 ${className}`} />;
}
