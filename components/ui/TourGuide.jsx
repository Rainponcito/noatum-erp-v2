import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, LayoutDashboard, Warehouse, PackagePlus, PackageMinus, ClipboardCheck,
  Truck, MapPin, ShieldCheck, History, Trophy, Activity, ListChecks, KeyRound, User,
  PartyPopper, ChevronLeft, ChevronRight, X,
} from 'lucide-react';
import { canAccessModule } from '@/lib/permissions';
import { TOUR_STEPS } from '@/lib/tour/steps';

const ICONS = {
  Sparkles, LayoutDashboard, Warehouse, PackagePlus, PackageMinus, ClipboardCheck,
  Truck, MapPin, ShieldCheck, History, Trophy, Activity, ListChecks, KeyRound, User, PartyPopper,
};

const FIND_TIMEOUT_MS = 3000;
const FIND_INTERVAL_MS = 100;
const MARGIN = 12;

// Tutorial de bienvenida tipo videojuego (PS5/Xbox): un overlay oscuro
// con un "recorte" (spotlight) sobre el elemento real de la pantalla que
// se está explicando, más una tarjeta con el tip. Recorre TODA la app —
// entre paso y paso puede cambiar de sección sola (onNavigate) antes de
// buscar el siguiente elemento a resaltar.
//
// El "recorte" se logra con clip-path: un solo polígono que traza el
// borde de toda la pantalla y, con una costura de ida y vuelta, entra y
// sale del rectángulo del elemento — el resultado visual es un agujero
// rectangular en el overlay oscuro, sin SVG ni canvas ni una segunda capa.
//
// `stepIndex` viaja CONTROLADO desde el padre (app/page.js), igual que
// `active` y `view` — nunca como estado propio acá. Este componente vive
// dentro de varios providers (AIAssistantProvider, QuickActionProvider,
// etc.) que se remontan solos cuando `view` cambia de sección — con
// stepIndex como useState local, cada paso que cambiaba de vista
// reiniciaba el tutorial al paso 1 sin ningún aviso ("aprieto Siguiente
// y no pasa nada"). app/page.js nunca se remonta, así que ahí el
// progreso sí sobrevive.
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

  // Si el paso pide otra vista y todavía no estamos ahí, navegar — la
  // búsqueda del elemento arranca recién cuando `view` ya coincide (ver
  // el próximo efecto), así no se busca en el DOM de la vista vieja.
  useEffect(() => {
    if (!active || !step) return;
    if (step.view && step.view !== view) {
      onNavigate?.(step.view);
    }
  }, [active, step, view, onNavigate]);

  // Busca el elemento data-tour="..." del paso actual, reintentando cada
  // 100ms hasta encontrarlo o hasta FIND_TIMEOUT_MS — la vista recién
  // navegada puede tardar un instante en montar/cargar datos. Si nunca
  // aparece (rol distinto, pantalla muy angosta, lo que sea), el paso
  // sigue mostrándose igual pero centrado, sin spotlight, en vez de
  // trabar el tutorial entero.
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
        // Un frame extra para que el scroll suave termine de acomodar
        // antes de medir — si se mide en el mismo tick, el rect todavía
        // refleja la posición previa al scroll.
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

  // Recalcular el recorte si cambia el tamaño de ventana o se hace
  // scroll manual mientras el paso ya está mostrado — sin esto, resaltar
  // algo y después girar el celular o hacer scroll dejaba el agujero
  // desalineado del elemento real.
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

  // Posición de la tarjeta: pegada al costado del recorte con más lugar
  // libre en la ventana; si no hay recorte (o todavía se está buscando),
  // va centrada en pantalla como un modal común.
  let cardStyle = {};
  let placement = 'center';
  if (rect) {
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    placement = spaceBelow >= 220 || spaceBelow >= spaceAbove ? 'below' : 'above';
    const top = placement === 'below' ? Math.min(rect.bottom + MARGIN + 8, window.innerHeight - 40) : undefined;
    const bottom = placement === 'above' ? Math.max(window.innerHeight - rect.top + MARGIN + 8, 16) : undefined;
    const left = Math.min(Math.max(rect.left, 16), Math.max(window.innerWidth - 336, 16));
    cardStyle = { position: 'fixed', left, top, bottom, width: 'min(320px, calc(100vw - 32px))' };
  }

  return createPortal(
    <div className="fixed inset-0 z-[95]">
      {/* Overlay oscuro con el recorte del spotlight. pointer-events lo
          traga todo a propósito (mismo criterio que un tutorial de
          consola: mientras dura, no se interactúa con el juego de
          fondo) — la única forma de avanzar es con los controles de la
          tarjeta. */}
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
          className="pointer-events-none absolute rounded-2xl ring-2 ring-blue-400 shadow-[0_0_0_4px_rgba(96,165,250,0.25)]"
          style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }}
        >
          <motion.div
            className="absolute inset-0 rounded-2xl ring-2 ring-blue-300"
            animate={{ opacity: [0.9, 0.2, 0.9] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={stepIndex}
          initial={{ opacity: 0, y: 10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className={placement === 'center'
            ? 'fixed left-1/2 top-1/2 w-[min(340px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2'
            : ''}
          style={placement !== 'center' ? cardStyle : undefined}
        >
          <div className="rounded-3xl border border-white/10 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-400/25 to-blue-500/10 ring-1 ring-inset ring-blue-500/25">
                <Icon size={19} className="text-blue-600 dark:text-blue-400" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black uppercase tracking-widest text-blue-500 dark:text-blue-400">
                  {stepIndex + 1} de {steps.length}
                </p>
                <h3 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white leading-tight">{step.title}</h3>
              </div>
              <button
                type="button"
                onClick={handleSkip}
                className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                aria-label="Saltar tutorial"
              >
                <X size={18} />
              </button>
            </div>

            <p className="mt-3 text-xs font-semibold leading-relaxed text-slate-600 dark:text-slate-300">{step.body}</p>

            {/* Puntitos de progreso — tocar uno salta directo a ese paso,
                mismo gesto que la paginación de fotos de iOS. */}
            <div className="mt-4 flex items-center justify-center gap-1.5">
              {steps.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onStepChange(i)}
                  aria-label={`Ir al paso ${i + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    i === stepIndex ? 'w-5 bg-blue-500' : 'w-1.5 bg-slate-250 dark:bg-slate-700 hover:bg-slate-350 dark:hover:bg-slate-600'
                  }`}
                />
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSkip}
                className="text-[11px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
              >
                Saltar tutorial
              </button>
              <div className="flex items-center gap-2">
                {stepIndex > 0 && (
                  <button
                    type="button"
                    onClick={handleBack}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label="Anterior"
                  >
                    <ChevronLeft size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNext}
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm shadow-blue-600/25 hover:bg-blue-700 cursor-pointer"
                >
                  {isLast ? '¡Listo!' : 'Siguiente'}
                  {!isLast && <ChevronRight size={15} />}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>,
    document.body
  );
}
