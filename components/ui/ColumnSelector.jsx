import React, { useState, useEffect, useRef } from 'react';
import { ClipboardList } from 'lucide-react';
import Button from './Button';

// Lista de llaves de columnas que representan el "Código Noatum" o identificadores clave
const ESSENTIAL_KEYS = ['id', 'itemId', 'codigoNoatum'];

export default function ColumnSelector({ columns, visibleColumns = [], onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleShowAll = () => {
    const allKeys = columns.map(c => c.key);
    onChange(allKeys);
  };

  const handleHideAll = () => {
    const essentialKeys = columns.filter(c => ESSENTIAL_KEYS.includes(c.key)).map(c => c.key);
    onChange(essentialKeys.length > 0 ? essentialKeys : [columns[0].key]);
  };

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      <Button 
        type="button" 
        variant="secondary" 
        size="md" 
        icon={ClipboardList} 
        onClick={() => setIsOpen(!isOpen)}
        className="border-slate-300 dark:border-slate-700 font-bold cursor-pointer select-none"
      >
        Columnas
      </Button>
      {isOpen && (
        <div className="absolute right-0 mt-2 z-50 w-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 shadow-xl text-slate-900 dark:text-slate-100 animate-scale-in max-h-96 md:max-h-[30rem] overflow-hidden flex flex-col">
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2.5 font-mono select-none border-b border-slate-100 dark:border-slate-900 pb-2">
            Columnas Visibles
          </p>
          
          {/* Acciones Rápidas */}
          <div className="grid grid-cols-2 gap-2 mb-3">
            <button 
              type="button"
              onClick={handleShowAll}
              className="text-[10px] uppercase font-extrabold py-2 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-650 transition text-slate-700 dark:text-slate-350 border border-slate-200 dark:border-slate-800 cursor-pointer min-h-[40px] flex items-center justify-center select-none"
            >
              Mostrar todo
            </button>
            <button 
              type="button"
              onClick={handleHideAll}
              className="text-[10px] uppercase font-extrabold py-2 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-650 transition text-slate-700 dark:text-slate-350 border border-slate-200 dark:border-slate-800 cursor-pointer min-h-[40px] flex items-center justify-center select-none"
            >
              Ocultar todo
            </button>
          </div>

          <div className="space-y-0.5 overflow-y-auto flex-1 pr-1 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-800">
            {columns.map((col) => {
              const isEssential = ESSENTIAL_KEYS.includes(col.key);
              const checked = isEssential || visibleColumns.includes(col.key);
              return (
                <label 
                  key={col.key} 
                  className={`flex items-center gap-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-900 px-2.5 py-3 md:py-2.5 rounded-xl text-xs font-bold select-none transition ${isEssential ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isEssential}
                    onChange={(e) => {
                      if (isEssential) return;
                      const next = e.target.checked
                        ? [...visibleColumns, col.key]
                        : visibleColumns.filter((k) => k !== col.key);
                      onChange(next);
                    }}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 text-blue-600 focus:ring-0 focus:ring-offset-0 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <span className={checked ? 'text-slate-900 dark:text-white font-extrabold' : 'text-slate-400 dark:text-slate-600 font-medium'}>
                    {col.label}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}