import React from 'react';

export const inputCls =
  'w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 outline-none transition-colors duration-75 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed shadow-sm uppercase';

export const inputErrCls =
  'w-full rounded-md border-2 border-red-500 dark:border-red-600 bg-red-50 dark:bg-slate-950 px-3.5 py-2 text-sm font-bold text-slate-900 dark:text-slate-100 outline-none transition-colors duration-75 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 shadow-sm uppercase';

const TextInput = React.forwardRef(function TextInput({
  error,
  className = '',
  value,
  defaultValue,
  ...props
}, ref) {
  return (
    <input
      ref={ref}
      {...props}
      value={value ?? ''}
      defaultValue={value === undefined ? defaultValue : undefined}
      className={`${error ? inputErrCls : inputCls} ${className}`}
    />
  );
});

export default TextInput;