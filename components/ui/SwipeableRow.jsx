"use client";

import React, { useRef, useState, useCallback } from 'react';

const LONG_PRESS_MS = 480;
const MOVE_CANCEL_PX = 10; // más que esto en cualquier eje cancela el long-press
const SWIPE_OPEN_PX = 76; // ancho del panel de acciones que queda revelado
const SWIPE_COMMIT_PX = 40; // umbral para que quede abierto al soltar

// Envuelve una fila/tarjeta y le agrega, sin tocar su contenido:
// - Mantener presionado -> onLongPress (ej. entrar en modo selección).
// - Deslizar a la izquierda -> revela acciones (ej. Eliminar), como en
//   Mail/WhatsApp. Deslizar hacia la derecha nunca se usa: en esta app
//   siempre lee de izquierda a derecha, así que solo una dirección evita
//   confundir con el gesto de "volver atrás" del navegador.
// Todo pasa por un único listener de touch (no dos hooks separados)
// porque swipe y long-press compiten por el mismo toque: hay que
// decidir cuál es cuál según cuánto se mueve el dedo, no se pueden
// escuchar por separado sin que se pisen.
export default function SwipeableRow({ children, onLongPress, actions, disabled = false, className = '' }) {
  const [translateX, setTranslateX] = useState(0);
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const startRef = useRef({ x: 0, y: 0, t: 0 });
  const gestureRef = useRef(null); // null | 'swipe' | 'cancelled'
  const longPressTimerRef = useRef(null);
  const longPressFiredRef = useRef(false);

  const maxReveal = -(SWIPE_OPEN_PX * (actions?.length || 1));

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const close = useCallback(() => {
    setTranslateX(0);
    setOpen(false);
  }, []);

  const handleTouchStart = useCallback((e) => {
    if (disabled) return;
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY, t: Date.now() };
    gestureRef.current = null;
    longPressFiredRef.current = false;
    setDragging(true);

    if (onLongPress && !open) {
      longPressTimerRef.current = setTimeout(() => {
        if (gestureRef.current === null) {
          longPressFiredRef.current = true;
          gestureRef.current = 'longpress';
          if (navigator.vibrate) navigator.vibrate(8);
          onLongPress();
        }
      }, LONG_PRESS_MS);
    }
  }, [disabled, onLongPress, open]);

  const handleTouchMove = useCallback((e) => {
    if (disabled || gestureRef.current === 'longpress' || gestureRef.current === 'cancelled') return;
    const t = e.touches[0];
    const dx = t.clientX - startRef.current.x;
    const dy = t.clientY - startRef.current.y;

    if (gestureRef.current === null) {
      if (Math.abs(dy) > MOVE_CANCEL_PX && Math.abs(dy) > Math.abs(dx)) {
        // Scroll vertical de la lista — no es nuestro gesto, se deja pasar.
        gestureRef.current = 'cancelled';
        clearLongPressTimer();
        return;
      }
      if (Math.abs(dx) > MOVE_CANCEL_PX && actions?.length) {
        gestureRef.current = 'swipe';
        clearLongPressTimer();
      } else {
        return;
      }
    }

    if (gestureRef.current === 'swipe') {
      e.preventDefault();
      const base = open ? maxReveal : 0;
      const next = Math.min(0, Math.max(maxReveal, base + dx));
      setTranslateX(next);
    }
  }, [disabled, open, maxReveal, actions, clearLongPressTimer]);

  const handleTouchEnd = useCallback(() => {
    clearLongPressTimer();
    setDragging(false);
    if (gestureRef.current === 'swipe') {
      const shouldOpen = translateX < -SWIPE_COMMIT_PX;
      setTranslateX(shouldOpen ? maxReveal : 0);
      setOpen(shouldOpen);
    }
    gestureRef.current = null;
  }, [translateX, maxReveal, clearLongPressTimer]);

  const handleTouchCancel = useCallback(() => {
    clearLongPressTimer();
    setDragging(false);
    gestureRef.current = null;
  }, [clearLongPressTimer]);

  // Si el gesto era long-press o el panel quedó abierto, el click que el
  // navegador dispara después del touchend no debe abrir el detalle —
  // se consume acá, antes de que llegue al onClick real del contenido.
  const handleClickCapture = useCallback((e) => {
    if (longPressFiredRef.current) {
      e.stopPropagation();
      e.preventDefault();
      longPressFiredRef.current = false;
      return;
    }
    if (open) {
      e.stopPropagation();
      e.preventDefault();
      close();
    }
  }, [open, close]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {actions?.length > 0 && (
        <div
          className="absolute inset-y-0 right-0 flex"
          style={{
            width: SWIPE_OPEN_PX * actions.length,
            // Sin esto, el rojo se transparenta detrás de la tarjeta
            // incluso cerrada — el fondo de Card en modo oscuro no es
            // 100% opaco (bg-slate-900/90), así que un panel siempre
            // presente ahí atrás se alcanza a ver como un "fantasma".
            opacity: translateX < -1 ? 1 : 0,
            pointerEvents: translateX < -1 ? 'auto' : 'none',
            transition: dragging ? 'none' : 'opacity 180ms ease',
          }}
        >
          {actions.map((action, i) => (
            <button
              key={i}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                close();
                action.onClick();
              }}
              className={`flex h-full flex-1 flex-col items-center justify-center gap-1 text-[10px] font-bold text-white active:brightness-90 ${action.tone === 'danger' ? 'bg-rose-600' : 'bg-slate-600'}`}
            >
              {action.icon && <action.icon size={17} strokeWidth={2.25} />}
              {action.label}
            </button>
          ))}
        </div>
      )}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onClickCapture={handleClickCapture}
        // Sin esto, mantener presionado también dispara la selección de
        // texto nativa del navegador (los "globitos" azules de iOS) al
        // mismo tiempo que nuestro long-press — se ve y se siente como
        // una página web, no como una app.
        className="select-none [-webkit-touch-callout:none]"
        style={{
          transform: `translateX(${translateX}px)`,
          transition: dragging ? 'none' : 'transform 200ms cubic-bezier(0.32,0.72,0,1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
