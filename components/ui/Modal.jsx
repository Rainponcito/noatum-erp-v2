import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import DiscardChangesDialog from './DiscardChangesDialog';

const DRAG_DISMISS_PX = 90;

// `isDirty`: cuando es true, cerrar el modal (fondo, X, tecla Escape)
// primero pide confirmación con el diálogo propio de la app (nunca
// window.confirm) en vez de descartar los cambios en el acto. Todas las
// pantallas usan este mismo Modal, así que la guarda cubre a todas por
// igual sin repetirla en cada una.
export default function Modal({ open, onClose, title, subtitle, children, wide = false, size = 'md', isDirty = false, contentClassName = '' }) {
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartYRef = useRef(null);

  const requestClose = useCallback(() => {
    if (isDirty) setConfirmingDiscard(true);
    else onClose();
  }, [isDirty, onClose]);

  // Arrastrar la manija hacia abajo cierra la hoja, como una sheet nativa
  // de iOS. Solo la manija inicia el gesto (no el contenido), para no
  // interferir con el scroll normal del cuerpo del modal.
  const handleDragStart = (e) => {
    dragStartYRef.current = e.touches[0].clientY;
    setDragging(true);
  };
  const handleDragMove = (e) => {
    if (dragStartYRef.current == null) return;
    const delta = e.touches[0].clientY - dragStartYRef.current;
    if (delta > 0) setDragY(delta);
  };
  const handleDragEnd = () => {
    if (dragStartYRef.current == null) return;
    dragStartYRef.current = null;
    setDragging(false);
    if (dragY > DRAG_DISMISS_PX) requestClose();
    setDragY(0);
  };

  useEffect(() => {
    if (!open) {
      setConfirmingDiscard(false);
      return;
    }
    const onKey = (e) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);

    // Prevent background scrolling
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, requestClose]);

  if (!open) return null;

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    xxl: 'max-w-7xl',
    full: 'max-w-full m-4',
  };

  const maxWidthClass = wide ? sizeClasses.lg : sizeClasses[size] || sizeClasses.md;

  // Portal directo a <body>: si este overlay `fixed` se queda anidado
  // dentro del árbol normal de la página, cualquier ancestro con un
  // `transform` inline (ej. el wrapper de PullToRefresh, que siempre
  // trae `transform: translateY(...)` puesto para animar el gesto de
  // tirar-para-refrescar, incluso en 0px) le crea un "containing block"
  // nuevo — el modal deja de posicionarse contra la pantalla real y
  // queda encerrado dentro de ese contenedor, con Header/BottomNavBar
  // (que sí quedan afuera) tapándolo o el modal viéndose recortado con
  // un hueco vacío enorme abajo. Portalear a body lo saca por completo
  // de esa cadena de ancestros, sin depender de que ningún componente de
  // más arriba se acuerde de no ponerle transform a nada.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-slate-900/60 dark:bg-slate-950/80 sm:items-center sm:p-4 animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-premium-xl flex flex-col max-h-[92vh] sm:max-h-[90vh] overflow-hidden animate-scale-in pb-[env(safe-area-inset-bottom)] sm:pb-0`}
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: dragging ? 'none' : 'transform 200ms ease' } : undefined}
      >
        {/* Manija tipo hoja nativa — solo en mobile, donde el modal sube
            desde abajo y toca el borde de la pantalla. Arrastrarla hacia
            abajo cierra la hoja, igual que en iOS. */}
        <div
          className="flex justify-center pt-2.5 pb-0.5 sm:hidden shrink-0 touch-none"
          onTouchStart={handleDragStart}
          onTouchMove={handleDragMove}
          onTouchEnd={handleDragEnd}
        >
          <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800/80 px-6 py-4.5">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 select-none">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-450 select-none font-sans">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Cerrar"
            className="rounded-full p-1.5 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className={`min-h-0 flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800 ${contentClassName}`}>
          {children}
        </div>
      </div>

      <DiscardChangesDialog
        open={confirmingDiscard}
        onConfirm={() => { setConfirmingDiscard(false); onClose(); }}
        onCancel={() => setConfirmingDiscard(false)}
      />
    </div>,
    document.body
  );
}
