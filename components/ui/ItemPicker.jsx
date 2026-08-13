import React, { useState, useMemo } from 'react';
import { displayNoatumCode, fuzzyIncludes } from '@/lib/helpers';
import { Search } from 'lucide-react';
import TextInput from './TextInput';

// Buscador de materiales reutilizado en Recepciones, Despachos y
// Preservación. Encuentra por Código Noatum, Item Code, TAG, descripción,
// proveedor, ubicación o código de recepción (REC-000001 — ver
// supabase/migrations/2026_recepciones_lineas_unidades.sql), ignorando
// mayúsculas/minúsculas, acentos y espacios. El material seleccionado (`value`) siempre se resuelve y se
// muestra, aunque la lista `items` que llega por props no lo incluya (por
// ejemplo, si el llamador la filtra) — así nunca se "pierde" la selección
// visualmente aunque el ítem no esté entre los resultados visibles.
export default function ItemPicker({ items = [], value, onChange, autoFocus }) {
  const [query, setQuery] = useState('');

  const selected = useMemo(() => items.find((it) => it.id === value) || null, [items, value]);

  const filtered = useMemo(() => {
    const q = query.trim();
    const base = !q ? items : items.filter((it) =>
      fuzzyIncludes(displayNoatumCode(it), q) ||
      fuzzyIncludes(it.itemCode, q) ||
      fuzzyIncludes(it.tag, q) ||
      fuzzyIncludes(it.descripcion, q) ||
      fuzzyIncludes(it.proveedor, q) ||
      fuzzyIncludes(it.ubicacion, q) ||
      fuzzyIncludes(it.recepcionCodigo, q)
    );
    // El seleccionado siempre queda visible primero en la lista, sin
    // importar el texto buscado — así el usuario confirma de un vistazo
    // que su elección sigue en pie.
    if (selected && !base.some((it) => it.id === selected.id)) {
      return [selected, ...base].slice(0, 80);
    }
    if (selected) {
      return [selected, ...base.filter((it) => it.id !== selected.id)].slice(0, 80);
    }
    return base.slice(0, 80);
  }, [items, query, selected]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <TextInput
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por Código Noatum, Item Code, TAG, descripción, proveedor o ubicación…"
          className="pl-9"
        />
      </div>
      <div
        className="w-full h-48 rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-1.5 overflow-y-auto space-y-1 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800"
      >
        {filtered.map((it) => {
          const isSelected = value === it.id;
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => onChange(it.id)}
              className={`w-full min-h-[44px] text-left rounded-lg px-3 py-2 text-xs font-medium font-sans transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                isSelected
                  ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900/60 border border-transparent'
              }`}
            >
              <div className="truncate">
                <span className="font-mono font-bold">{displayNoatumCode(it)}</span>
                <span className="mx-1.5 text-slate-300 dark:text-slate-700">|</span>
                <span>{it.descripcion}</span>
              </div>
              <div className="shrink-0 flex items-center gap-1.5">
                {it.tag && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-500 dark:text-slate-400 font-mono">
                    {it.tag}
                  </span>
                )}
                <span className="text-[9px] text-slate-400 dark:text-slate-550 truncate">
                  ({it.proveedor || 'Sin Prov'})
                </span>
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500 font-sans select-none">
            Sin resultados
          </div>
        )}
      </div>
      {selected && (
        <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-400 font-sans">
          Seleccionado: <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{displayNoatumCode(selected)}</span> — <span className="font-medium text-slate-800 dark:text-slate-200">{selected.descripcion}</span>
        </div>
      )}
    </div>
  );
}
