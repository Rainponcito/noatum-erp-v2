import React from 'react';

export default function Card({
  children,
  className = '',
  hoverable = false,
  padding = 'p-5',
  rounded = 'rounded-2xl',
  shadow = 'shadow-premium',
  onClick,
  ...props
}) {
  // padding/rounded/shadow son props a propósito, no className: dos
  // utilities de Tailwind para la misma propiedad (ej. p-5 del default
  // acá + un p-4 colado en className) compiten en el CSS generado, y
  // cuál gana no depende del orden en el string de clases — depende del
  // orden en que Tailwind las emitió, que no es previsible desde acá.
  // Eso ya causó un bug real: el ícono de KpiCard se salía del borde de
  // la tarjeta porque el padding/radio efectivos no eran los que el
  // componente pedía.
  // Sin backdrop-blur: es una de las propiedades CSS más caras de pintar
  // (sobre todo en GPUs de gama baja/Android) y este componente se usa
  // decenas de veces por pantalla — era la causa principal de que la
  // app se sintiera trabada al navegar en tablets con menos potencia.
  // dark:bg-slate-900/90 (antes /60) compensa la opacidad que el blur
  // aportaba, para que se siga viendo sólido sin necesitar el efecto.
  const baseClass = `${rounded} border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 ${padding} ${shadow} transition-[transform,box-shadow,border-color] duration-200`;
  const hoverClass = hoverable
    ? 'hover:-translate-y-1 hover:border-slate-350 dark:hover:border-slate-700/80 hover:shadow-premium-lg'
    : '';

  if (onClick) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick(e);
          }
        }}
        className={`${baseClass} ${hoverClass} text-left w-full cursor-pointer active:scale-[0.98] active:duration-75 focus:outline-none focus:ring-2 focus:ring-primary-500/20 ${className}`}
        {...props}
      >
        {children}
      </div>
    );
  }

  return (
    <div className={`${baseClass} ${hoverClass} ${className}`} {...props}>
      {children}
    </div>
  );
}
