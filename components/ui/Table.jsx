import React from 'react';

export default function Table({ children, className = '', containerClassName = '', maxH = '700px', ...props }) {
  return (
    <div 
      style={{ maxHeight: maxH }}
      className={`w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#131b35]/40 shadow-premium overflow-y-auto scrollbar-thin scrollbar-track-slate-105 dark:scrollbar-track-[#131b35]/20 scrollbar-thumb-slate-350 dark:scrollbar-thumb-slate-850 ${containerClassName}`}
    >
      <table className={`min-w-max w-full text-sm table-auto border-collapse text-center bg-white dark:bg-transparent ${className}`} {...props}>
        {children}
      </table>
    </div>
  );
}

export function THead({ children, className = '', ...props }) {
  return (
    <thead 
      className={`sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#182245]/90 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 [&_th]:!px-5 [&_th]:!py-4 [&_th]:align-middle [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-r [&_th]:border-slate-200 dark:[&_th]:border-slate-800/50 [&_th]:!text-center ${className}`} 
      {...props}
    >
      {children}
    </thead>
  );
}

export function TBody({ children, className = '', ...props }) {
  return (
    <tbody 
      className={`divide-y divide-slate-200 dark:divide-slate-800/60 bg-transparent [&_td]:!px-5 [&_td]:!py-4 [&_td]:align-middle [&_td]:text-sm [&_td]:font-medium [&_td]:text-slate-850 dark:[&_td]:text-slate-300 [&_td]:border-b [&_td]:border-r [&_td]:border-slate-200 dark:[&_td]:border-slate-800/40 [&_td]:!text-center [&_tr:nth-child(odd)]:bg-slate-50/20 [&_tr:nth-child(odd)]:dark:bg-[#131b35]/15 [&_tr]:hover:bg-slate-100/45 dark:[&_tr]:hover:bg-[#1c2957]/40 [&_tr]:transition-colors [&_tr]:duration-200 ${className}`} 
      {...props}
    >
      {children}
    </tbody>
  );
}