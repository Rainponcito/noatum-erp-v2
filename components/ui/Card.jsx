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
  // padding/rounded/shadow son props y no className a propósito: dos
  // utilities de Tailwind para lo mismo compiten sin orden predecible.
  // Causó un bug real con el ícono de KpiCard saliéndose del borde.
  // sin backdrop-blur (caro de pintar, notable en tablets Android);
  // /90 en vez de /60 compensa la opacidad que daba el blur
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
