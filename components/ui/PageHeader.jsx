import React from 'react';

// Por debajo de sm va plano: sin tarjeta, sin borde, sin la barra de
// gradiente arriba ni el "eyebrow" — esa tarjeta-hero se lee como el
// header de una landing page de SaaS, no como la pantalla de una lista
// nativa (Gmail no mete "Bandeja de entrada" dentro de una tarjeta con
// sombra y una franja de color arriba). De sm en adelante (tablet/desktop)
// se mantiene la versión con tarjeta de siempre.
export default function PageHeader({ eyebrow, title, subtitle, actions, children }) {
  return (
    <section
      data-tour="page-header"
      className="rounded-none sm:rounded-3xl border-0 sm:border border-transparent sm:border-slate-200 bg-transparent sm:bg-white shadow-none sm:shadow-premium sm:dark:border-slate-800 sm:dark:bg-slate-900/70"
    >
      <div className="relative px-0 py-1 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 hidden h-1 rounded-t-3xl bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 sm:block" />
        <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            {eyebrow && <p className="mb-1 hidden text-[11px] font-bold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400 sm:block">{eyebrow}</p>}
            <h1 className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white sm:text-2xl lg:text-3xl">{title}</h1>
            {subtitle && <p className="mt-1 sm:mt-1.5 max-w-3xl text-xs sm:text-sm leading-5 sm:leading-6 text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children && <div className="mt-3 sm:mt-5">{children}</div>}
      </div>
    </section>
  );
}
