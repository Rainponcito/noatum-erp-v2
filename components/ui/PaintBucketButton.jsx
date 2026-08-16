import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PaintBucket, Eraser } from 'lucide-react';
import { PAINT_PALETTE } from '@/lib/constants';
import Button from './Button';

// Bote de pintura tipo Excel: en vez de un único color fijo, al apretar
// el botón aparece un círculo de colores (la paleta de "relleno" de
// Excel) para elegir con qué resaltar las filas seleccionadas. Puramente
// visual — nunca se guarda en la base ni lo ven otros usuarios.
// El popover se posiciona con position:fixed calculado desde el botón
// (no absolute dentro del propio contenedor) porque las barras que lo
// alojan (CentroPreservacionLista, ItemsView) usan overflow-hidden para
// redondear sus esquinas, y eso recortaría un popover absolute.
// Portal directo a <body> (igual que Modal.jsx / AIAssistantWidget.jsx):
// este botón vive dentro de PullToRefresh, cuyo wrapper siempre trae un
// `transform` inline puesto (aunque sea translateY(0px), para animar el
// gesto de tirar-para-refrescar) — eso le crea un "containing block"
// nuevo a cualquier descendiente `fixed`, así que sin portal el popover
// quedaba atrapado ahí adentro en vez de posicionarse contra la pantalla
// real: "aparece en cualquier lado de la app" reportado por un usuario.
export default function PaintBucketButton({ disabled, disabledClear, onPaint, onClear }) {
  const [anchor, setAnchor] = useState(null);
  const btnRef = useRef(null);
  const popoverRef = useRef(null);

  const toggleOpen = () => {
    if (anchor) { setAnchor(null); return; }
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) setAnchor({ top: rect.bottom + 6, left: rect.left });
  };

  useEffect(() => {
    if (!anchor) return;
    const close = (e) => {
      if (!popoverRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setAnchor(null);
    };
    const closeOnScroll = () => setAnchor(null);
    window.addEventListener('mousedown', close);
    window.addEventListener('scroll', closeOnScroll, true);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', closeOnScroll, true);
    };
  }, [anchor]);

  return (
    <div className="flex items-center gap-1.5" ref={btnRef}>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        icon={PaintBucket}
        disabled={disabled}
        onClick={toggleOpen}
        data-tour="paint-bucket"
      >
        Bote de pintura
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={Eraser}
        disabled={disabledClear}
        onClick={onClear}
      >
        Limpiar color
      </Button>

      {anchor && createPortal(
        <div
          ref={popoverRef}
          className="fixed z-50 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-premium dark:border-slate-800 dark:bg-[#131314]"
          style={{ top: anchor.top, left: anchor.left }}
        >
          {PAINT_PALETTE.map((c) => (
            <button
              key={c.key}
              type="button"
              title={c.label}
              onClick={() => { onPaint(c.key); setAnchor(null); }}
              className="h-6 w-6 shrink-0 rounded-full ring-1 ring-inset ring-black/10 transition-transform hover:scale-110 dark:ring-white/10"
              style={{ backgroundColor: c.swatch }}
            />
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}
