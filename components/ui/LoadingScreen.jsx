import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// Mensajes de la pantalla de carga: rotan solos, dan la sensación de que
// algo real está pasando en vez de un texto fijo parpadeando — mismo
// truco que usan Notion/Linear/Slack en su splash. Puramente cosmético
// (no reflejan el progreso real de useAppData, que es una sola carga),
// pero el tiempo real de carga es corto así que nunca se nota el
// desfase.
const MENSAJES = ['Conectando con la bodega', 'Sincronizando inventario', 'Cargando turno actual', 'Verificando sesión'];

// Primer pantallazo real de la app (antes de que useAppData termine de
// cargar) — vale la pena que se sienta a producto terminado, no a un
// spinner genérico, ya que es lo primero que ve cualquiera cada vez que
// abre Noatum ERP. Todo acá son transforms/opacity (nunca propiedades que
// disparen layout/paint pesado) a propósito: esta pantalla la ve gente
// entrando desde tablets viejas de bodega, el mismo público que ya tuvo
// problemas de rendimiento con +6.000 movimientos cargados — un splash
// bonito no puede ser la razón de que la app arranque más lenta ahí.
export default function LoadingScreen() {
  const [msgIndex, setMsgIndex] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setMsgIndex((i) => (i + 1) % MENSAJES.length), 1400);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-slate-950 text-slate-100">
      {/* Textura de grilla muy tenue — el detalle que separa "pantalla
          negra con logo" de "producto premium" (mismo recurso que usan
          los splash de Linear/Vercel). Casi imperceptible a propósito. */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(148,163,184,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.5) 1px, transparent 1px)',
          backgroundSize: '46px 46px',
        }}
      />

      {/* Corchetes de esquina estilo HUD/torre de control — el mismo
          lenguaje visual "industrial" que ya usa Torre de Control (pantalla
          tipo aeropuerto), para que el primer pantallazo ya anticipe de qué
          tipo de app se trata, no un splash genérico intercambiable. Solo
          bordes estáticos, cero costo de animación. */}
      {[
        'top-6 left-6 border-t-2 border-l-2',
        'top-6 right-6 border-t-2 border-r-2',
        'bottom-6 left-6 border-b-2 border-l-2',
        'bottom-6 right-6 border-b-2 border-r-2',
      ].map((pos) => (
        <div key={pos} className={`pointer-events-none absolute h-8 w-8 rounded-sm border-blue-500/20 ${pos}`} />
      ))}

      {/* Resplandor ambiental: 3 auroras en los colores reales de la marca
          (rojo del isotipo, azul del wordmark, celeste de acento), cada
          una a su propio ritmo — en vez de un solo blob pulsando, se lee
          como una atmósfera con profundidad detrás del logo. */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <motion.div
          className="absolute h-[420px] w-[420px] rounded-full bg-blue-600/20 blur-[110px]"
          animate={{ scale: [1, 1.15, 1], opacity: [0.4, 0.7, 0.4] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="absolute h-[260px] w-[260px] translate-x-[-140px] translate-y-[60px] rounded-full bg-rose-600/15 blur-[90px]"
          animate={{ scale: [1, 1.25, 1], opacity: [0.25, 0.5, 0.25] }}
          transition={{ duration: 4.4, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
        />
        <motion.div
          className="absolute h-[300px] w-[300px] translate-x-[150px] translate-y-[-70px] rounded-full bg-sky-400/15 blur-[100px]"
          animate={{ scale: [1, 1.2, 1], opacity: [0.25, 0.55, 0.25] }}
          transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut', delay: 1.1 }}
        />
      </div>

      {/* Viñeta radial — oscurece los bordes para que la atención quede
          centrada en el logo, en vez de un negro plano uniforme. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(2,6,23,0.92)_78%)]" />

      <div className="relative flex flex-col items-center gap-8 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.85, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex items-center justify-center"
        >
          {/* Anillo punteado orbitando: track decorativo (no un spinner de
              carga — por eso es punteado y gira lento) alrededor de la
              tarjeta, mismo lenguaje que el "radar" de Torre de Control. */}
          <svg className="pointer-events-none absolute h-[220px] w-[220px] animate-[spin_14s_linear_infinite] opacity-40" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="47" fill="none" stroke="#38bdf8" strokeWidth="0.6" strokeDasharray="1.2 5" strokeLinecap="round" />
          </svg>
          <svg className="pointer-events-none absolute h-[178px] w-[178px] animate-[spin_10s_linear_infinite_reverse] opacity-25" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="47" fill="none" stroke="#f43f5e" strokeWidth="0.6" strokeDasharray="0.6 8" strokeLinecap="round" />
          </svg>

          {/* Aura de color rotando detrás de la tarjeta — en los colores
              reales de la marca (rojo del isotipo + azul del wordmark),
              ovalada y MUY desenfocada a propósito: así se lee como un
              brillo que cambia de color, no como una figura girando con
              bordes visibles. */}
          <div className="absolute -inset-10 rounded-full bg-gradient-to-tr from-rose-600 via-blue-600 to-blue-900 opacity-40 blur-2xl animate-[spin_8s_linear_infinite]" />

          <motion.div
            className="relative overflow-hidden rounded-2xl bg-white px-7 py-4 shadow-[0_20px_60px_-15px_rgba(37,99,235,0.5)]"
            animate={{ scale: [1, 1.015, 1] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <div className="flex items-center justify-center">
              <img src="/logo.png" alt="Noatum Logistics" width={197} height={48} className="h-12 w-[197px] object-contain" />
            </div>
            {/* Brillo diagonal recorriendo la tarjeta — el toque de
                "reveal premium" que usan Apple/Stripe/Linear. */}
            <motion.div
              className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/70 to-transparent"
              style={{ transform: 'skewX(-20deg)' }}
              animate={{ x: ['-120%', '340%'] }}
              transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 1.4, ease: 'easeInOut' }}
            />
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.45 }}
          className="flex flex-col items-center gap-3.5"
        >
          {/* Barra de progreso indeterminada (estilo carga de app nativa)
              en vez del spinner suelto de antes, con un leve resplandor
              para que se lea como un trazo de luz, no un chip plano. */}
          <div className="h-1 w-44 overflow-hidden rounded-full bg-slate-800/80">
            <motion.div
              className="h-full w-1/2 rounded-full bg-gradient-to-r from-blue-500 to-indigo-400 shadow-[0_0_12px_2px_rgba(59,130,246,0.6)]"
              animate={{ x: ['-100%', '220%'] }}
              transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
            />
          </div>
          {/* Mensaje rotativo con crossfade — key=msgIndex hace que
              AnimatePresence trate cada texto como una entrada/salida
              propia en vez de solo reemplazar el contenido de golpe. */}
          <div className="relative h-4 w-56 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.span
                key={msgIndex}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="absolute inset-0 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500"
              >
                {MENSAJES[msgIndex]}…
              </motion.span>
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
