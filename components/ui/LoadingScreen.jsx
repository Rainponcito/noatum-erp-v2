import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// mensajes cosméticos nomás, no reflejan el progreso real de useAppData
const MENSAJES = ['Conectando con la bodega', 'Sincronizando inventario', 'Cargando turno actual', 'Verificando sesión'];

// splash antes de que useAppData termine de cargar.
// ojo: solo transform/opacity, nada de layout/paint pesado — esto lo ven
// tablets viejas de bodega, las mismas que ya sufrían con +6000 movimientos
export default function LoadingScreen() {
  const [msgIndex, setMsgIndex] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setMsgIndex((i) => (i + 1) % MENSAJES.length), 1400);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-slate-950 text-slate-100">
      {/* grilla tenue de fondo, casi imperceptible a propósito */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(148,163,184,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.5) 1px, transparent 1px)',
          backgroundSize: '46px 46px',
        }}
      />

      {/* corchetes estilo HUD, mismo lenguaje que Torre de Control */}
      {[
        'top-6 left-6 border-t-2 border-l-2',
        'top-6 right-6 border-t-2 border-r-2',
        'bottom-6 left-6 border-b-2 border-l-2',
        'bottom-6 right-6 border-b-2 border-r-2',
      ].map((pos) => (
        <div key={pos} className={`pointer-events-none absolute h-8 w-8 rounded-sm border-blue-500/20 ${pos}`} />
      ))}

      {/* 3 auroras en colores de marca, cada una a su ritmo */}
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

      {/* viñeta radial, atención al centro */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(2,6,23,0.92)_78%)]" />

      <div className="relative flex flex-col items-center gap-8 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.85, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex items-center justify-center"
        >
          {/* anillo punteado decorativo, no es el spinner de carga */}
          <svg className="pointer-events-none absolute h-[220px] w-[220px] animate-[spin_14s_linear_infinite] opacity-40" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="47" fill="none" stroke="#38bdf8" strokeWidth="0.6" strokeDasharray="1.2 5" strokeLinecap="round" />
          </svg>
          <svg className="pointer-events-none absolute h-[178px] w-[178px] animate-[spin_10s_linear_infinite_reverse] opacity-25" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="47" fill="none" stroke="#f43f5e" strokeWidth="0.6" strokeDasharray="0.6 8" strokeLinecap="round" />
          </svg>

          {/* MUY desenfocada a propósito, si no se nota que es una figura girando */}
          <div className="absolute -inset-10 rounded-full bg-gradient-to-tr from-rose-600 via-blue-600 to-blue-900 opacity-40 blur-2xl animate-[spin_8s_linear_infinite]" />

          <motion.div
            className="relative overflow-hidden rounded-2xl bg-white px-7 py-4 shadow-[0_20px_60px_-15px_rgba(37,99,235,0.5)]"
            animate={{ scale: [1, 1.015, 1] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <div className="flex items-center justify-center">
              <img src="/logo.png" alt="Noatum Logistics" width={197} height={48} className="h-12 w-[197px] object-contain" />
            </div>
            {/* brillo diagonal recorriendo la tarjeta */}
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
          {/* barra indeterminada estilo app nativa */}
          <div className="h-1 w-44 overflow-hidden rounded-full bg-slate-800/80">
            <motion.div
              className="h-full w-1/2 rounded-full bg-gradient-to-r from-blue-500 to-indigo-400 shadow-[0_0_12px_2px_rgba(59,130,246,0.6)]"
              animate={{ x: ['-100%', '220%'] }}
              transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
            />
          </div>
          {/* key=msgIndex para que AnimatePresence anime cada texto como entrada/salida propia */}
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
