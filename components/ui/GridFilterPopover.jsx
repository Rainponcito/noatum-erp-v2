import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Search, ArrowUpDown } from 'lucide-react';

const HIDE_ALL_SENTINEL = ' __NOATUM_HIDE_ALL__ ';

// Menú de filtro/orden posicionado en coordenadas de pantalla exactas —
// pensado para colgar del ícono nativo de encabezado de Glide Data Grid
// (hasMenu + onHeaderMenuClick, que ya da el Rectangle real de esa
// columna) en vez de vivir en una barra aparte. Misma lógica de checklist
// que components/ui/HeaderFilter.jsx (que sigue usándose en tablas HTML
// planas), pero controlada desde afuera: se abre/cierra por prop, no por
// su propio botón.
export default function GridFilterPopover({ anchor, label, uniqueValues = [], selectedValues = [], onChange, onSort, sortDir, onClose }) {
  const [search, setSearch] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  if (!anchor) return null;

  const filteredValues = uniqueValues.filter((val) => String(val ?? '').toLowerCase().includes(search.toLowerCase()));
  const isHideAll = selectedValues.length === 1 && selectedValues[0] === HIDE_ALL_SENTINEL;
  const isFilteredActive = selectedValues.length > 0;

  const handleToggleValue = (val) => {
    if (selectedValues.length === 0) {
      onChange(uniqueValues.filter((v) => v !== val));
    } else if (isHideAll) {
      onChange([val]);
    } else if (selectedValues.includes(val)) {
      onChange(selectedValues.filter((v) => v !== val));
    } else {
      onChange([...selectedValues, val]);
    }
  };

  // Se ancla debajo-izquierda del ícono, pero se recorta si no entra en
  // la ventana (columnas cerca del borde derecho de la pantalla).
  const width = 240;
  const left = Math.min(anchor.x, window.innerWidth - width - 12);
  const top = anchor.y + anchor.height + 4;

  return createPortal(
    <div
      ref={ref}
      className="fixed z-50 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131314] p-3 shadow-premium text-slate-800 dark:text-slate-205 text-left text-xs animate-fade-in"
      style={{ left, top, width }}
      onClick={(e) => e.stopPropagation()}
    >
      {onSort && (
        <div className="flex flex-col gap-1 mb-2.5 border-b border-slate-150 dark:border-slate-800 pb-2.5 select-none">
          <button
            type="button"
            onClick={() => { onSort('asc'); onClose(); }}
            className={`flex items-center gap-2 w-full text-left px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded font-semibold transition-colors cursor-pointer text-slate-700 dark:text-slate-350 ${sortDir === 'asc' ? 'text-primary-500 font-bold bg-primary-500/5' : ''}`}
          >
            <ArrowUpDown size={12} className="text-slate-400 shrink-0" />
            Ordenar Ascendente (A-Z)
          </button>
          <button
            type="button"
            onClick={() => { onSort('desc'); onClose(); }}
            className={`flex items-center gap-2 w-full text-left px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded font-semibold transition-colors cursor-pointer text-slate-700 dark:text-slate-350 ${sortDir === 'desc' ? 'text-primary-500 font-bold bg-primary-500/5' : ''}`}
          >
            <ArrowUpDown size={12} className="scale-y-[-1] text-slate-400 shrink-0" />
            Ordenar Descendente (Z-A)
          </button>
        </div>
      )}
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 font-mono select-none">Filtrar: {label}</p>
      <div className="relative mb-2">
        <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input
          autoFocus
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar..."
          className="w-full pl-8 pr-2 py-1 text-xs rounded-md border border-slate-250 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500"
        />
      </div>
      <div className="flex gap-2 mb-2 border-b border-slate-150 dark:border-slate-800 pb-2 text-[10px]">
        <button type="button" onClick={() => onChange([])} className="text-blue-600 dark:text-blue-400 font-bold hover:underline cursor-pointer">Mostrar Todo</button>
        <span className="text-slate-300 dark:text-slate-700">|</span>
        <button type="button" onClick={() => onChange([HIDE_ALL_SENTINEL])} className="text-slate-500 hover:underline cursor-pointer">Ocultar Todo</button>
      </div>
      <div className="max-h-40 overflow-y-auto space-y-1 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700">
        {filteredValues.map((val) => {
          const isChecked = !isHideAll && (selectedValues.length === 0 || selectedValues.includes(val));
          return (
            <label key={String(val)} className="flex items-center gap-2 px-1 py-1 hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => handleToggleValue(val)}
                className="rounded border-slate-350 dark:border-slate-700 bg-white dark:bg-slate-950 text-blue-600 focus:ring-0 focus:ring-offset-0 h-3 w-3"
              />
              <span className="truncate font-sans font-semibold text-slate-700 dark:text-slate-300">
                {val === '' || val === null || val === undefined ? '—' : String(val)}
              </span>
            </label>
          );
        })}
        {filteredValues.length === 0 && <p className="text-[10px] text-slate-400 text-center py-2">Sin resultados</p>}
      </div>
    </div>,
    document.body
  );
}
