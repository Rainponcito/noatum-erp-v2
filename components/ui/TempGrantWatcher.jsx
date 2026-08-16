import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Hourglass, X } from 'lucide-react';

const AVISO_MINUTOS = 10;

// Cartel global (visible en cualquier pantalla, no solo en Perfil) para
// quien tiene un acceso temporal de Soporte activo — cuenta regresiva
// flotante arriba de todo (estilo "isla dinámica"), y una ventana
// emergente única cuando quedan 10 minutos o menos. Se apoya en el
// polling que useAuth.js ya hace cada 5s (no arma un timer propio), así
// que la precisión del aviso es esa misma ventana de ~5s. El popup se
// rearma solo si aparece un `expiraEn` distinto (un acceso nuevo),
// guardado en un ref — cerrarlo no vuelve a molestar por ESE mismo acceso.
export default function TempGrantWatcher({ user }) {
  const [avisado, setAvisado] = useState(null); // expiraEn del último aviso ya mostrado/descartado
  const [showPopup, setShowPopup] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const expiraEn = user?.tempGrant?.expiraEn || null;
  const remainingMs = expiraEn ? new Date(expiraEn).getTime() - Date.now() : null;

  useEffect(() => {
    if (!expiraEn || remainingMs === null) return;
    if (remainingMs <= AVISO_MINUTOS * 60_000 && avisado !== expiraEn) {
      setShowPopup(true);
    }
  }, [expiraEn, remainingMs, avisado]);

  if (!mounted || !expiraEn || remainingMs === null || remainingMs <= 0) return null;

  const totalMin = Math.max(0, Math.round(remainingMs / 60000));
  const texto = totalMin < 60 ? `${totalMin} min` : `${Math.floor(totalMin / 60)}h ${totalMin % 60}min`;

  return createPortal(
    <>
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        className="fixed inset-x-0 top-3 z-[70] flex justify-center px-3"
      >
        <div className="flex items-center gap-2 rounded-full bg-slate-900/90 px-4 py-2 text-[11px] font-bold text-white shadow-lg shadow-black/20 backdrop-blur-md ring-1 ring-white/10">
          <Hourglass size={13} className="text-amber-400" />
          <span>Acceso Soporte temporal — vence en {texto}</span>
        </div>
      </motion.div>

      <AnimatePresence>
        {showPopup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className="w-full max-w-sm rounded-3xl border border-amber-400/25 bg-white dark:bg-slate-900 p-5 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/25 to-amber-500/10 ring-1 ring-inset ring-amber-500/25">
                    <Hourglass size={19} className="text-amber-600 dark:text-amber-400" />
                  </div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">Tu acceso Soporte<br />está por vencer</h3>
                </div>
                <button
                  type="button"
                  onClick={() => { setAvisado(expiraEn); setShowPopup(false); }}
                  className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="mt-3.5 text-xs font-semibold leading-relaxed text-slate-600 dark:text-slate-300">
                Te quedan {texto}. Cuando se acabe vuelves sola/o a tu rol normal — si necesitas más tiempo, pídele a Soporte que te lo extienda.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
}
