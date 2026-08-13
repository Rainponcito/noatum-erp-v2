import React, { useRef, useState, useCallback, useEffect } from 'react';
import { Camera, Images, X, ZoomIn, ChevronLeft, ChevronRight } from 'lucide-react';

function compressImage(file, maxDim = 1000, quality = 0.62) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('No se pudo decodificar la imagen'));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function PhotoCapture({ photos = [], onChange, maxPhotos = 15 }) {
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [viewerIndex, setViewerIndex] = useState(null);

  async function handleFiles(e) {
    // Sacar el foco del input apenas se cierra la cámara/galería — si se
    // queda enfocado, el navegador (sobre todo en celular) desplaza la
    // pantalla entera para "mostrarlo", aunque esté oculto — se ve como
    // un salto brusco hacia abajo al volver de sacar/elegir la foto.
    e.target.blur();
    const files = Array.from(e.target.files || []);
    const input = e.target;
    if (!files.length) return;
    try {
      const room = Math.max(0, maxPhotos - photos.length);
      const toProcess = files.slice(0, room);
      // Compresión en paralelo
      const compressed = await Promise.all(toProcess.map((f) => compressImage(f)));
      onChange([...photos, ...compressed]);
    } catch (err) {
      console.error('Error al comprimir la imagen:', err);
    } finally {
      if (input) input.value = '';
    }
  }

  const closeViewer = useCallback(() => setViewerIndex(null), []);
  const showPrev = useCallback(() => setViewerIndex((i) => (i === null ? null : (i - 1 + photos.length) % photos.length)), [photos.length]);
  const showNext = useCallback(() => setViewerIndex((i) => (i === null ? null : (i + 1) % photos.length)), [photos.length]);

  useEffect(() => {
    if (viewerIndex === null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') closeViewer();
      if (e.key === 'ArrowLeft') showPrev();
      if (e.key === 'ArrowRight') showNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerIndex, closeViewer, showPrev, showNext]);

  return (
    <div className="space-y-3 font-sans">
      <div className="flex flex-wrap gap-3">
        {photos.map((src, i) => (
          <div
            key={i}
            className="relative h-20 w-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 shadow-sm overflow-hidden group"
          >
            <button
              type="button"
              onClick={() => setViewerIndex(i)}
              className="block h-full w-full cursor-zoom-in"
              title="Ver en pantalla completa"
            >
              <img src={src} alt={`Evidencia ${i + 1}`} className="h-full w-full object-cover transition-transform group-hover:scale-105" />
              <span className="absolute inset-0 flex items-center justify-center bg-slate-950/0 group-hover:bg-slate-950/20 transition-colors">
                <ZoomIn size={16} className="text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChange(photos.filter((_, j) => j !== i))}
              className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-lg bg-red-600 text-white shadow-sm hover:bg-red-700 transition border border-white dark:border-slate-950 cursor-pointer min-h-[30px] min-w-[30px]"
              aria-label="Eliminar foto"
            >
              <X size={12} strokeWidth={2.5} />
            </button>
          </div>
        ))}

        {photos.length < maxPhotos && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex h-20 w-20 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-350 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 text-slate-550 dark:text-slate-400 hover:border-blue-600 hover:text-blue-600 dark:hover:border-blue-500 dark:hover:text-blue-400 transition cursor-pointer select-none min-h-[44px] px-1 text-center"
            >
              <Camera size={18} />
              <span className="text-[10px] font-extrabold uppercase tracking-wider leading-tight text-center block w-full">
                Tomar foto
              </span>
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="flex h-20 w-20 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-350 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 text-slate-550 dark:text-slate-400 hover:border-blue-600 hover:text-blue-600 dark:hover:border-blue-500 dark:hover:text-blue-400 transition cursor-pointer select-none min-h-[44px] px-1 text-center"
            >
              <Images size={18} />
              <span className="text-[10px] font-extrabold uppercase tracking-wider leading-tight text-center block w-full">
                Galería
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Tomar foto: fuerza cámara trasera en móvil (sin multiple: capture no lo soporta bien) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFiles}
      />
      {/* Elegir de galería: sin capture, admite selección múltiple */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFiles}
      />

      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {photos.length} de {maxPhotos} fotos seleccionadas.
      </p>

      {viewerIndex !== null && photos[viewerIndex] && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-slate-950/95 animate-fade-in" role="dialog" aria-modal="true">
          <div className="flex items-center justify-between px-4 py-3 pt-safe text-white shrink-0">
            <span className="text-sm font-bold tabular-nums">{viewerIndex + 1} / {photos.length}</span>
            <button
              type="button"
              onClick={closeViewer}
              className="p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
              title="Cerrar"
            >
              <X size={18} />
            </button>
          </div>
          <div className="relative flex-1 flex items-center justify-center px-2 pb-safe overflow-hidden">
            {photos.length > 1 && (
              <button
                type="button"
                onClick={showPrev}
                className="absolute left-1 sm:left-4 top-1/2 -translate-y-1/2 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="Anterior"
              >
                <ChevronLeft size={22} />
              </button>
            )}
            <img src={photos[viewerIndex]} alt={`Evidencia ${viewerIndex + 1}`} className="max-h-full max-w-full object-contain select-none" />
            {photos.length > 1 && (
              <button
                type="button"
                onClick={showNext}
                className="absolute right-1 sm:right-4 top-1/2 -translate-y-1/2 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="Siguiente"
              >
                <ChevronRight size={22} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
