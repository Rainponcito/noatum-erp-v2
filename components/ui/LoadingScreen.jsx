import React from 'react';
import { motion } from 'framer-motion';

// Primer pantallazo real de la app (antes de que useAppData termine de
// cargar) — vale la pena que se sienta a producto terminado, no a un
// spinner genérico, ya que es lo primero que ve cualquiera cada vez que
// abre Noatum ERP.
export default function LoadingScreen() {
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

      {/* Resplandor ambiental detrás del logo — sutil "respiro" de fondo,
          no un patrón cargado que compita con el logo. */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <motion.div
          className="h-[380px] w-[380px] rounded-full bg-blue-600/20 blur-[110px]"
          animate={{ scale: [1, 1.15, 1], opacity: [0.45, 0.75, 0.45] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>

      {/* Viñeta radial — oscurece los bordes para que la atención quede
          centrada en el logo, en vez de un negro plano uniforme. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(2,6,23,0.92)_78%)]" />

      <div className="relative flex flex-col items-center gap-7 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.85, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative"
        >
          {/* Aura de color rotando detrás de la tarjeta — en los colores
              reales de la marca (rojo del isotipo + azul del wordmark),
              ovalada y MUY desenfocada a propósito: así se lee como un
              brillo que cambia de color, no como una figura girando con
              bordes visibles. */}
          <div className="absolute -inset-10 rounded-full bg-gradient-to-tr from-rose-600 via-blue-600 to-blue-900 opacity-40 blur-2xl animate-[spin_8s_linear_infinite]" />
          <div className="relative overflow-hidden rounded-2xl bg-white px-7 py-4 shadow-[0_20px_60px_-15px_rgba(37,99,235,0.5)]">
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
          </div>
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
          <div className="h-1 w-40 overflow-hidden rounded-full bg-slate-800/80">
            <motion.div
              className="h-full w-1/2 rounded-full bg-gradient-to-r from-blue-500 to-indigo-400 shadow-[0_0_12px_2px_rgba(59,130,246,0.6)]"
              animate={{ x: ['-100%', '220%'] }}
              transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
            />
          </div>
          <motion.span
            className="font-mono text-[11px] font-bold uppercase tracking-[0.25em] text-slate-500"
            animate={{ opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          >
            Iniciando ERP
          </motion.span>
        </motion.div>
      </div>
    </div>
  );
}
