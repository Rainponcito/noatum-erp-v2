'use client';

import './globals.css';

// Boundary de último recurso: solo se activa si el propio RootLayout
// (app/layout.js) falla al renderizar — reemplaza el layout entero, así
// que tiene que declarar su propio <html>/<body> e importar los estilos
// globales directamente.
export default function GlobalError({ error, reset }) {
  return (
    <html lang="es">
      <body>
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-slate-100">
          <p className="text-sm font-bold uppercase tracking-wide text-rose-400">Error crítico</p>
          <h1 className="text-2xl font-extrabold">La aplicación no pudo iniciar</h1>
          <p className="max-w-md text-sm text-slate-400">
            Ocurrió un error inesperado al cargar Noatum ERP. Recarga la página; si el problema continúa, avisa al equipo técnico.
          </p>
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
      </body>
    </html>
  );
}
