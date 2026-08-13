import React, { useState, useEffect } from 'react';
import { Loader2, ImageOff } from 'lucide-react';

async function loadPhotos(tipo, recordId) {
  try {
    const res = await fetch(`/api/photos?tipo=${tipo}&recordId=${recordId}`);
    if (res.ok) return await res.json();
    return [];
  } catch (err) {
    console.error('Error al cargar fotos:', err);
    return [];
  }
}

export default function PhotoGallery({ tipo, recordId, fotoCount }) {
  const [photos, setPhotos] = useState(null);
  const [prevParams, setPrevParams] = useState({ tipo, recordId, fotoCount });

  if (tipo !== prevParams.tipo || recordId !== prevParams.recordId || fotoCount !== prevParams.fotoCount) {
    setPrevParams({ tipo, recordId, fotoCount });
    setPhotos(null);
  }

  useEffect(() => {
    let cancelled = false;
    if (fotoCount) {
      loadPhotos(tipo, recordId).then((p) => {
        if (!cancelled) setPhotos(p);
      });
    } else {
      setPhotos([]);
    }
    return () => {
      cancelled = true;
    };
  }, [tipo, recordId, fotoCount]);

  if (!fotoCount) return null;

  if (photos === null) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500 py-2 select-none">
        <Loader2 size={12} className="animate-spin text-blue-500" />
        <span>Cargando fotos…</span>
      </div>
    );
  }

  if (!photos.length) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 py-2 select-none">
        <ImageOff size={13} />
        <span>No se pudieron cargar las fotos</span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-3 py-1">
      {photos.map((photo, i) => {
        const src = typeof photo === 'string' ? photo : photo.ruta;
        return (
          <a
            key={i}
            href={src}
            target="_blank"
            rel="noreferrer"
            className="h-20 w-20 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm hover:border-blue-500 dark:hover:border-blue-450 hover:shadow-md transition-all duration-150 transform hover:scale-[1.02]"
          >
            <img src={src} alt={`Evidencia ${i + 1}`} className="h-full w-full object-cover" />
          </a>
        );
      })}
    </div>
  );
}

