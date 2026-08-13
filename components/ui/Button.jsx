import React from 'react';
import { Loader2 } from 'lucide-react';

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  icon: Icon,
  iconRight: IconRight,
  loading = false,
  disabled = false,
  ...props
}) {
  const sizes = {
    sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-md',
    md: 'px-4 py-2 text-sm gap-2 rounded-md',
    lg: 'px-5 py-2.5 text-base gap-2.5 rounded-md',
    icon: 'p-2 rounded-md',
  };

  const variants = {
    primary: 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm border border-transparent focus:ring-blue-600/30',
    secondary: 'bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 border-2 border-slate-300 dark:border-slate-700 focus:ring-slate-500/30 shadow-sm',
    confirm: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm border border-transparent focus:ring-emerald-600/30',
    danger: 'bg-red-600 hover:bg-red-700 text-white shadow-sm border border-transparent focus:ring-red-600/30',
    warning: 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm border border-transparent focus:ring-amber-500/30',
    ghost: 'hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-transparent',
    table: 'px-2 py-1 text-xs gap-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 border-2 border-slate-300 dark:border-slate-700 shadow-sm',
    quick: 'bg-blue-100 hover:bg-blue-200 dark:bg-blue-900 dark:hover:bg-blue-800 text-blue-700 dark:text-blue-300 border-2 border-transparent font-bold',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-bold transition-[transform,background-color,opacity] duration-100 outline-none focus:ring-2 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    >
      {loading ? (
        <Loader2 size={size === 'sm' ? 14 : 16} strokeWidth={2.5} className="animate-spin" />
      ) : (
        Icon && <Icon size={size === 'sm' ? 16 : 18} strokeWidth={2.5} />
      )}
      {children}
      {!loading && IconRight && <IconRight size={size === 'sm' ? 16 : 18} strokeWidth={2.5} />}
    </button>
  );
}