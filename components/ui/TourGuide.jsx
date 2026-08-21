import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, LayoutDashboard, Warehouse, PackagePlus, PackageMinus, ClipboardCheck,
  Truck, MapPin, ShieldCheck, History, Trophy, Activity, ListChecks, KeyRound, User,
  PartyPopper, ChevronLeft, ChevronRight, X, Lightbulb,
} from 'lucide-react';
import { canAccessModule } from '@/lib/permissions';
import { TOUR_STEPS } from '@/lib/tour/steps';

const ICONS = {
  Sparkles, LayoutDashboard, Warehouse, PackagePlus, PackageMinus, ClipboardCheck,
  Truck, MapPin, ShieldCheck, History, Trophy, Activity, ListChecks, KeyRound, User, PartyPopper,
};

const FIND_TIMEOUT_MS = 3000;
const FIND_INTERVAL_MS = 100;
const MARGIN = 14;
const CARD_WIDTH = 400;

// Marcas de esquina tipo HUD sobre el recorte resaltado — más "esto exacto" que un simple brillo redondo.
const CORNER_POSITIONS = ['tl', 'tr', 'bl', 'br'];
const CORNER_CLASS = {
  tl: '-left-1 -top-1 border-l-[3px] border-t-[3px] rounded-tl-lg',
  tr: '-right-1 -top-1 border-r-[3px] border-t-[3px] rounded-tr-lg',
  bl: '-left-1 -bottom-1 border-l-[3px] border-b-[3px] rounded-bl-lg',
  br: '-right-1 -bottom-1 border-r-[3px] border-b-[3px] rounded-br-lg',
};

// Tutorial tipo videojuego: overlay oscuro con un recorte (spotlight)
// sobre el elemento real, más una tarjeta con el tip. Recorre toda la app
// y puede cambiar de sección sola (onNavigate) entre pasos.
//
// El recorte usa clip-path con un solo polígono (entra y sale del
// rectángulo del elemento) — no hace falta SVG ni una segunda capa.
//
// stepIndex viaja controlado desde app/page.js, nunca como estado local:
// los providers que envuelven este componente se remontan al cambiar de
// vista, y con estado local eso reiniciaba el tutorial al paso 1.
export default function TourGuide({ active, user, view, stepIndex, onStepChange, onNavigate, onFinish }) {
  const steps = React.useMemo(
    () => TOUR_STEPS.filter((s) => !s.view || canAccessModule(user?.role, s.view)),
    [user?.role]
  );

  const [rect, setRect] = useState(null);
  const [searching, setSearching] = useState(true);
  const [mounted, setMounted] = useState(false);
  const searchTimer = useRef(null);
  const searchDeadline = useRef(0);

  useEffect(() => setMounted(true), []);

  const step = steps[stepIndex] || null;

  // navega si el paso pide otra vista; la búsqueda del elemento espera a que view coincida (próximo efecto)
  useEffect(() => {
    if (!active || !step) return;
    if (step.view && step.view !== view) {
      onNavigate?.(step.view);
    }
  }, [active, step, view, onNavigate]);

  // Reintenta cada 100ms hasta encontrar el data-tour del paso o hasta
  // FIND_TIMEOUT_MS. Si nunca aparece, el paso se muestra centrado sin
  // spotlight en vez de trabar el tutorial.
  useEffect(() => {
    if (searchTimer.current) { clearInterval(searchTimer.current); searchTimer.current = null; }
    if (!active || !step) { setRect(null); setSearching(false); return; }
    if (!step.target) { setRect(null); setSearching(false); return; }
    if (step.view && step.view !== view) { setRect(null); setSearching(true); return; }

    setSearching(true);
    setRect(null);
    searchDeadline.current = Date.now() + FIND_TIMEOUT_MS;

    const tryFind = () => {
      const el = document.querySelector(`[data-tour="${step.target}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        // frame extra para que el scroll suave termine antes de medir el rect
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setRect(el.getBoundingClientRect());
            setSearching(false);
          });
        });
        clearInterval(searchTimer.current);
        searchTimer.current = null;
        return;
      }
      if (Date.now() > searchDeadline.current) {
        clearInterval(searchTimer.current);
        searchTimer.current = null;
        setSearching(false); // se rinde: muestra el paso centrado, sin spotlight
      }
    };

    tryFind();
    searchTimer.current = setInterval(tryFind, FIND_INTERVAL_MS);
    return () => { if (searchTimer.current) clearInterval(searchTimer.current); };
  }, [active, step, view]);

  // recalcula el recorte en resize/scroll — si no, rotar el celular deja el agujero desalineado
  useEffect(() => {
    if (!active || !step?.target || searching) return;
    const recompute = () => {
      const el = document.querySelector(`[data-tour="${step.target}"]`);
      if (el) setRect(el.getBoundingClientRect());
    };
    window.addEventListener('resize', recompute);
    window.addEventListener('scroll', recompute, true);
    return () => {
      window.removeEventListener('resize', recompute);
      window.removeEventListener('scroll', recompute, true);
    };
  }, [active, step, searching]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e) => {
      if (e.key === 'Escape') handleSkip();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') handleNext();
      else if (e.key === 'ArrowLeft') handleBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, stepIndex, steps.length]);

  if (!mounted || !active || !step) return null;

  const isLast = stepIndex === steps.length - 1;
  const handleNext = () => { if (isLast) onFinish?.(); else onStepChange((i) => Math.min(i + 1, steps.length - 1)); };
  const handleBack = () => onStepChange((i) => Math.max(i - 1, 0));
  const handleSkip = () => onFinish?.();

  const Icon = ICONS[step.icon] || Sparkles;

  // Tarjeta pegada al lado del recorte con más espacio libre; sin recorte
  // va centrada como un modal.
  // maxHeight + overflow-y interno es la red de seguridad: sin tope, con
  // texto largo el botón "Siguiente" puede quedar fuera de la pantalla.
  let cardStyle = {};
  let placement = 'center';
  if (rect) {
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    placement = spaceBelow >= 300 || spaceBelow >= spaceAbove ? 'below' : 'above';
    const top = placement === 'below' ? Math.min(rect.bottom + MARGIN + 8, window.innerHeight - 40) : undefined;
    const bottom = placement === 'above' ? Math.max(window.innerHeight - rect.top + MARGIN + 8, 16) : undefined;
    const left = Math.min(Math.max(rect.left, 16), Math.max(window.innerWidth - (CARD_WIDTH + 16), 16));
    const maxHeight = placement === 'below' ? Math.max(window.innerHeight - top - 16, 160) : Math.max(window.innerHeight - bottom - 16, 160);
    cardStyle = { position: 'fixed', left, top, bottom, width: `min(${CARD_WIDTH}px, calc(100vw - 32px))`, maxHeight };
  } else {
    cardStyle = { maxHeight: 'calc(100vh - 32px)' };
  }

  return createPortal(
    <div className="fixed inset-0 z-[95]">
      {/* Overlay oscuro con el recorte. Traga todos los pointer-events a propósito — solo se avanza con los controles de la tarjeta. */}
      <div
        className="absolute inset-0 bg-slate-950/70 transition-all duration-300"
        style={rect ? {
          clipPath: `polygon(0% 0%, 0% 100%, ${rect.left - 4}px 100%, ${rect.left - 4}px ${rect.top - 4}px, ${rect.right + 4}px ${rect.top - 4}px, ${rect.right + 4}px ${rect.bottom + 4}px, ${rect.left - 4}px ${rect.bottom + 4}px, ${rect.left - 4}px 100%, 100% 100%, 100% 0%)`,
        } : undefined}
      />

      {rect && (
        <motion.div
          key={step.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="pointer-events-none absolute rounded-2xl ring-[3px] ring-blue-400 shadow-[0_0_0_5px_rgba(96,165,250,0.3),0_0_32px_rgba(59,130,246,0.35)]"
          style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }}
        >
          {/* Anillo que respira, marcando "esto es" de forma continua. */}
          <motion.div
            className="absolute inset-0 rounded-2xl ring-2 ring-blue-300"
            animate={{ opacity: [0.9, 0.25, 0.9] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          />
          {/* ping tipo radar: anillo que crece y se desvanece en loop, para encontrar el recorte al cambiar de paso */}
          <motion.div
            className="absolute inset-0 rounded-2xl border-2 border-blue-300"
            initial={{ opacity: 0.6, scale: 1 }}
            animate={{ opacity: 0, scale: 1.12 }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
          />
          {/* corner brackets tipo HUD, encima del anillo */}
          {CORNER_POSITIONS.map((corner) => (
            <span key={corner} className={`absolute h-4 w-4 border-blue-300 ${CORNER_CLASS[corner]}`} />
          ))}
        </motion.div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={stepIndex}
          initial={{ opacity: 0, y: 14, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          className={placement === 'center'
            ? `fixed left-1/2 top-1/2 w-[min(${CARD_WIDTH}px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2`
            : ''}
          style={placement !== 'center' ? { position: cardStyle.position, left: cardStyle.left, top: cardStyle.top, bottom: cardStyle.bottom, width: cardStyle.width } : undefined}
        >
          <div
            className="rounded-3xl border border-white/10 bg-white dark:bg-slate-900 p-6 sm:p-7 shadow-2xl overflow-y-auto"
            style={{ maxHeight: cardStyle.maxHeight }}
          >
            <div className="flex items-start gap-4">
              <motion.div
                initial={{ scale: 0.5, rotate: -8 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 300, damping: 16, delay: 0.05 }}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-400/25 to-blue-500/10 ring-1 ring-inset ring-blue-500/25"
              >
                <Icon size={26} className="text-blue-600 dark:text-blue-400" />
              </motion.div>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-blue-500 dark:text-blue-400">
                  {step.category && (
                    <>
                      <span>{step.category}</span>
                      <span className="text-blue-300 dark:text-blue-700">·</span>
                    </>
                  )}
                  <span>Paso {stepIndex + 1} de {steps.length}</span>
                </p>
                <h3 className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white leading-tight">{step.title}</h3>
              </div>
              <button
                type="button"
                onClick={handleSkip}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300 cursor-pointer transition-colors"
                aria-label="Saltar tutorial"
              >
                <X size={20} />
              </button>
            </div>

            <p className="mt-4 text-sm font-semibold leading-relaxed text-slate-600 dark:text-slate-300">{step.body}</p>

            {/* tip corto, separado del body — nunca repite lo que ya dice */}
            {step.tip && (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 px-3 py-2.5 ring-1 ring-inset ring-amber-500/20">
                <Lightbulb size={14} className="mt-0.5 shrink-0 text-amber-500 dark:text-amber-400" />
                <p className="text-xs font-semibold leading-snug text-amber-800 dark:text-amber-300">{step.tip}</p>
              </div>
            )}

            {/* progreso + puntitos; tocar uno salta directo a ese paso */}
            <div className="mt-5 h-1 w-full overflow-hidden rounded-full bg-slate-150 dark:bg-slate-800">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400"
                initial={false}
                animate={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }}
                transition={{ type: 'spring', stiffness: 260, damping: 30 }}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {steps.map((s, i) => {
                // hueco extra entre bloques de categoría, para distinguir la sección sin leer nada
                const nuevoBloque = i > 0 && s.category && s.category !== steps[i - 1].category;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onStepChange(i)}
                    aria-label={`Ir al paso ${i + 1}: ${s.title}`}
                    title={s.title}
                    className={`h-2 rounded-full transition-all cursor-pointer ${nuevoBloque ? 'ml-2' : ''} ${
                      i === stepIndex ? 'w-6 bg-blue-500' : 'w-2 bg-slate-250 dark:bg-slate-700 hover:bg-slate-350 dark:hover:bg-slate-600'
                    }`}
                  />
                );
              })}
            </div>

            <div className="mt-5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSkip}
                className="text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
              >
                Saltar tutorial
              </button>
              <div className="flex items-center gap-2">
                {stepIndex > 0 && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={handleBack}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label="Anterior"
                  >
                    <ChevronLeft size={18} />
                  </motion.button>
                )}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={handleNext}
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm shadow-blue-600/25 hover:bg-blue-700 cursor-pointer"
                >
                  {isLast ? '¡Listo!' : 'Siguiente'}
                  {!isLast && <ChevronRight size={16} />}
                </motion.button>
              </div>
            </div>

            {/* atajos de teclado, ocultos en táctil (md: mismo criterio que el resto de la app) */}
            <p className="mt-3 hidden md:flex items-center justify-center gap-3 text-[10px] font-semibold text-slate-400 dark:text-slate-600">
              <span className="flex items-center gap-1"><kbd className="rounded border border-slate-250 dark:border-slate-700 px-1.5 py-0.5 font-mono">←</kbd><kbd className="rounded border border-slate-250 dark:border-slate-700 px-1.5 py-0.5 font-mono">→</kbd> moverte</span>
              <span className="flex items-center gap-1"><kbd className="rounded border border-slate-250 dark:border-slate-700 px-1.5 py-0.5 font-mono">Enter</kbd> siguiente</span>
              <span className="flex items-center gap-1"><kbd className="rounded border border-slate-250 dark:border-slate-700 px-1.5 py-0.5 font-mono">Esc</kbd> saltar</span>
            </p>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>,
    document.body
  );
}
