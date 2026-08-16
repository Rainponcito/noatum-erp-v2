import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Hourglass, X } from 'lucide-react';

const AVISO_MINUTOS = 10;

// Cartel global (visible en cualquier pantalla, no solo en Perfil) para
// quien tiene un acceso temporal de Soporte activo — cuenta regresiva
// arriba de todo, y una ventana emergente única cuando quedan 10 minutos
// o menos. Se apoya en el polling que useAuth.js ya hace cada 5s (no
// arma un timer propio), así que la precisión del aviso es esa misma
// ventana de ~5s. El popup se rearma solo si aparece un `expiraEn`
// distinto (un acceso nuevo), guardado en un ref — cerrarlo no vuelve a
// molestar por ESE mismo acceso.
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
      <div className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-[11px] font-extrabold text-amber-950 shadow-md">
        <Hourglass size={13} />
        Acceso Soporte temporal — vence en {texto}
      </div>

      {showPopup && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border-2 border-amber-400/40 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Hourglass size={20} className="text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Tu acceso Soporte está por vencer</h3>
              </div>
              <button
                type="button"
                onClick={() => { setAvisado(expiraEn); setShowPopup(false); }}
                className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Te quedan {texto}. Cuando se acabe volvés sola/o a tu rol normal — si necesitás más tiempo, pedile a Soporte que te lo extienda.
            </p>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
