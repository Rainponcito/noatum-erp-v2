'use client';

import { useEffect } from 'react';

// Boundary de errores a nivel de página — sin esto, un error de render en
// cualquier vista (Materiales, Recepción, Protocolo Digital, etc.) dejaba
// toda la pantalla en blanco, sin forma de recuperarse sin recargar y
// perder lo que se estuviera escribiendo en un formulario abierto.
export default function Error({ error, reset }) {
  useEffect(() => {
    console.error('Error no controlado:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-slate-100">
      <p className="text-sm font-bold uppercase tracking-wide text-rose-400">Algo salió mal</p>
      <h1 className="text-2xl font-extrabold">No pudimos cargar esta pantalla</h1>
      <p className="max-w-md text-sm text-slate-400">
        Ocurrió un error inesperado. Puedes intentar de nuevo — si el problema sigue, avisa al equipo técnico.
      </p>
      {/* Detalle técnico visible a propósito (mensaje + digest de Next.js,
          nunca datos de usuario) — mientras se investiga esta clase de
          errores, poder leer/copiar esto directo de la pantalla ahorra
          rondas enteras de ida y vuelta pidiendo capturas. */}
      {(error?.message || error?.digest) && (
        <div className="mt-1 max-w-md rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-left">
          {error?.message && (
            <p className="break-words font-mono text-[11px] text-rose-300">{error.message}</p>
          )}
          {error?.digest && (
            <p className="mt-1 font-mono text-[10px] text-slate-500">digest: {error.digest}</p>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => reset()}
        className="mt-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-700 cursor-pointer"
      >
        Reintentar
      </button>
    </div>
  );
}
