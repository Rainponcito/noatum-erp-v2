import React from 'react';
import { Search, X } from 'lucide-react';
import TextInput from './TextInput';

// Buscador con ícono de lupa + botón de limpiar (×) que aparece solo
// cuando hay texto escrito — patrón estándar en cualquier app nativa
// (Mail, Contactos, Ajustes de iOS), sin el cual la única forma de
// borrar una búsqueda es seleccionar todo el texto a mano.
export default function SearchInput({ value, onChange, onClear, className = '', inputClassName = '', ...props }) {
  const hasValue = Boolean(value);
  const handleClear = () => {
    if (onClear) onClear();
    else onChange?.({ target: { value: '' } });
  };
  return (
    <div className={`relative ${className}`}>
      <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <TextInput
        value={value}
        onChange={onChange}
        className={`pl-10 ${hasValue ? 'pr-9' : ''} ${inputClassName}`}
        {...props}
      />
      {hasValue && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Limpiar búsqueda"
          className="absolute right-2 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 active:scale-90 transition-all"
        >
          <X size={13} strokeWidth={2.5} />
        </button>
      )}
    </div>
  );
}
