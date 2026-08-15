import React, { useState, useMemo, useEffect } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Truck, Pencil, ChevronRight } from 'lucide-react';
import SearchInput from '@/components/ui/SearchInput';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import ColumnSelector from '@/components/ui/ColumnSelector';
import Table, { THead, TBody } from '@/components/ui/Table';
import { formatDisplay, displayNoatumCode, fuzzyIncludes } from '@/lib/helpers';
import HeaderFilter from '@/components/ui/HeaderFilter';
import { DEFAULT_HEADERS } from '@/lib/constants';
import { useDebouncedValue } from '@/lib/hooks';

function MovimientosView({ 
  movimientos = [], 
  items = [], 
  customHeaders = {}, 
  stockTransitions = {},
  onOpenHeadersConfig,
  exportToExcel,
  validaciones
}) {
  const [searchDraft, setSearchDraft] = useState('');
  const query = useDebouncedValue(searchDraft, 250);
  const [columnFilters, setColumnFilters] = useState({});
  const [mounted, setMounted] = useState(false);
  const [density, setDensity] = useState('standard');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setDensity(localStorage.getItem('noatum_cell_density') || 'standard');
      const handleDensity = () => {
        setDensity(localStorage.getItem('noatum_cell_density') || 'standard');
      };
      window.addEventListener('noatum_density_changed', handleDensity);
      return () => window.removeEventListener('noatum_density_changed', handleDensity);
    }
  }, []);

  const densityStyles = {
    compact: 'px-2 py-1 text-[11px] font-mono',
    standard: 'px-3.5 py-3 text-xs',
    relaxed: 'px-5 py-4 text-sm'
  };
  const dStyle = densityStyles[density] || densityStyles.standard;

  const handleSearchChange = (e) => {
    setSearchDraft(e.target.value);
  };

  const [filterTipo, setFilterTipo] = useState('Todos');
  const [sortKey, setSortKey] = useState('fechaHora');
  const [sortDir, setSortDir] = useState('desc');

  const itemsById = useMemo(() => Object.fromEntries(items.map((it) => [it.id, it])), [items]);

  const allColumns = [
    { key: 'fechaHora', label: customHeaders.fecha || DEFAULT_HEADERS.fecha || "FECHA" },
    { key: 'itemId', label: customHeaders.id || DEFAULT_HEADERS.id },
    { key: 'descripcion', label: customHeaders.descripcion || DEFAULT_HEADERS.descripcion },
    { key: 'tipo', label: "TIPO" },
    { key: 'cantidad', label: customHeaders.cantidad || DEFAULT_HEADERS.cantidad },
    { key: 'stockAnterior', label: customHeaders.stockAnterior || DEFAULT_HEADERS.stockAnterior },
    { key: 'stockResultante', label: customHeaders.stockResultante || DEFAULT_HEADERS.stockResultante },
    { key: 'detalle', label: customHeaders.detalle || DEFAULT_HEADERS.detalle },
    { key: 'usuario', label: customHeaders.usuario || DEFAULT_HEADERS.usuario }
  ];

  const [visibleColumns, setVisibleColumns] = useState(['fechaHora', 'itemId', 'descripcion', 'tipo', 'cantidad', 'stockAnterior', 'stockResultante', 'detalle', 'usuario']);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem('noatum_visible_cols_historial');
    if (stored) {
      try { setVisibleColumns(JSON.parse(stored)); } catch (err) {}
    }
  }, []);

  useEffect(() => {
    if (mounted) {
      localStorage.setItem('noatum_visible_cols_historial', JSON.stringify(visibleColumns));
    }
  }, [visibleColumns, mounted]);

  const uniqueValuesForCol = useMemo(() => {
    const keys = allColumns.map(c => c.key);
    const map = {};
    for (const key of keys) {
      const set = new Set();
      for (const m of movimientos) {
        let cellVal = '';
        const it = itemsById[m.itemId];
        const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
        
        if (key === 'fechaHora') cellVal = `${m.fecha} ${m.hora}`;
        else if (key === 'itemId') cellVal = String(displayNoatumCode(it));
        else if (key === 'descripcion') cellVal = String(it?.descripcion || '');
        else if (key === 'tipo') cellVal = String(m.tipo);
        else if (key === 'cantidad') cellVal = String(m.cantidad);
        else if (key === 'stockAnterior') cellVal = String(trans.stockAnterior);
        else if (key === 'stockResultante') cellVal = String(trans.stockResultante);
        else if (key === 'usuario') cellVal = String(m.usuario || '');
        else cellVal = String(m[key] || '');
        
        set.add(cellVal);
      }
      map[key] = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return map;
  }, [movimientos, itemsById, stockTransitions]);

  const filtered = useMemo(() => {
    const q = query.trim();
    return movimientos.filter((m) => {
      if (filterTipo !== 'Todos' && m.tipo !== filterTipo) return false;

      // Apply column-specific checklist filters
      for (const [key, selectedList] of Object.entries(columnFilters)) {
        if (!selectedList || selectedList.length === 0) continue;
        let cellVal = '';
        const it = itemsById[m.itemId];
        const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
        
        if (key === 'fechaHora') cellVal = `${m.fecha} ${m.hora}`;
        else if (key === 'itemId') cellVal = String(displayNoatumCode(it));
        else if (key === 'descripcion') cellVal = String(it?.descripcion || '');
        else if (key === 'tipo') cellVal = String(m.tipo);
        else if (key === 'cantidad') cellVal = String(m.cantidad);
        else if (key === 'stockAnterior') cellVal = String(trans.stockAnterior);
        else if (key === 'stockResultante') cellVal = String(trans.stockResultante);
        else if (key === 'usuario') cellVal = String(m.usuario || '');
        else cellVal = String(m[key] || '');

        if (!selectedList.includes(cellVal)) return false;
      }

      if (!q) return true;
      const it = itemsById[m.itemId];
      // fuzzyIncludes ignora tildes, mayúsculas, guiones y espacios —
      // "ntm000123" o "ntm 000123" encuentran "NTM-000123" igual, y ahora
      // también busca por guía (antes no se podía encontrar un movimiento
      // por su guía acá, solo por descripción/código/detalle/usuario).
      return (
        fuzzyIncludes(it?.descripcion, q) ||
        fuzzyIncludes(displayNoatumCode(it), q) ||
        fuzzyIncludes(m.detalle, q) ||
        fuzzyIncludes(m.usuario, q) ||
        fuzzyIncludes(m.guia, q) ||
        fuzzyIncludes(it?.proveedor, q) ||
        fuzzyIncludes(it?.itemCode, q)
      );
    });
  }, [movimientos, query, filterTipo, itemsById, columnFilters, stockTransitions]);

  // Ordenación interactiva de movimientos
  const ordenados = useMemo(() => {
    let list = [...filtered];
    if (!sortKey) return list;
    const dir = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const itA = itemsById[a.itemId];
      const itB = itemsById[b.itemId];
      const transA = stockTransitions[a.id] || { stockAnterior: 0, stockResultante: 0 };
      const transB = stockTransitions[b.id] || { stockAnterior: 0, stockResultante: 0 };

      if (sortKey === 'itemId') {
        const codeA = displayNoatumCode(itA) || '';
        const codeB = displayNoatumCode(itB) || '';
        return codeA.localeCompare(codeB, undefined, { numeric: true }) * dir;
      }
      if (sortKey === 'descripcion') {
        return (itA?.descripcion || '').localeCompare(itB?.descripcion || '') * dir;
      }
      if (sortKey === 'tipo') {
        return a.tipo.localeCompare(b.tipo) * dir;
      }
      if (sortKey === 'cantidad') {
        return (a.cantidad - b.cantidad) * dir;
      }
      if (sortKey === 'stockAnterior') {
        return (transA.stockAnterior - transB.stockAnterior) * dir;
      }
      if (sortKey === 'stockResultante') {
        return (transA.stockResultante - transB.stockResultante) * dir;
      }
      if (sortKey === 'fechaHora') {
        const fullA = `${a.fecha} ${a.hora}`;
        const fullB = `${b.fecha} ${b.hora}`;
        return fullA.localeCompare(fullB) * dir;
      }
      if (sortKey === 'usuario') {
        return (a.usuario || '').localeCompare(b.usuario || '') * dir;
      }
      if (sortKey === 'detalle') {
        return (a.detalle || '').localeCompare(b.detalle || '') * dir;
      }
      return 0;
    });
    return list;
  }, [filtered, sortKey, sortDir, itemsById, stockTransitions]);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [query, filterTipo]);

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;

  const paginated = useMemo(() => {
    return ordenados.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  }, [ordenados, currentPage]);

  const handleExport = () => {
    const activeCols = allColumns.filter(c => visibleColumns.includes(c.key));
    const headers = activeCols.map(c => c.label);
    const data = ordenados.map(m => {
      const it = itemsById[m.itemId];
      const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
      return activeCols.map(c => {
        if (c.key === 'itemId') return displayNoatumCode(it);
        if (c.key === 'descripcion') return it?.descripcion || '';
        if (c.key === 'stockAnterior') return trans.stockAnterior;
        if (c.key === 'stockResultante') return trans.stockResultante;
        if (c.key === 'fechaHora') return `${m.fecha} ${m.hora}`;
        return m[c.key] || '';
      });
    });
    exportToExcel(data, "noatum_historial_movimientos.xls", headers);
  };

  const thresholdRule = (validaciones || []).find(r => r.id === 'stock_minimo_alerta');
  const threshold = thresholdRule ? Number(thresholdRule.valor) : 5;

  return (
    <div className="space-y-4 font-sans animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput value={searchDraft} onChange={handleSearchChange} onClear={() => setSearchDraft('')} placeholder="Buscar por ítem, guía, detalle o usuario…" className="w-full sm:max-w-sm" />
        <div className="flex flex-wrap items-center gap-2">
          <ColumnSelector columns={allColumns} visibleColumns={visibleColumns} onChange={setVisibleColumns} />
          
          <Button variant="secondary" size="md" icon={Pencil} onClick={onOpenHeadersConfig} className="border-slate-250 dark:border-slate-800 text-slate-700 dark:text-slate-200">
            Encabezados
          </Button>

          <Button variant="secondary" size="md" icon={ArrowDownToLine} onClick={handleExport} className="border-slate-250 dark:border-slate-800 text-slate-700 dark:text-slate-200">
            Exportar a Excel
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-slate-50 dark:bg-slate-900/40 p-3 rounded-2xl border border-slate-150 dark:border-slate-800/80 select-none">
        {['Todos', 'Entrada', 'Salida'].map((t) => (
          <button 
            key={t} 
            onClick={() => setFilterTipo(t)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-all duration-150 cursor-pointer ${
              filterTipo === t 
                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 shadow-sm' 
                : 'bg-white dark:bg-slate-950/60 text-slate-650 dark:text-slate-455 border border-slate-250 dark:border-slate-800 hover:border-slate-350 dark:hover:border-slate-700'
            }`}
          >
            {t}
          </button>
        ))}
        <span className="ml-auto text-xs font-bold text-slate-500 font-mono select-none">{filtered.length} de {movimientos.length} movimientos · bitácora del sistema</span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Truck} title="Sin movimientos" subtitle="No se encontraron movimientos que coincidan con los filtros." />
      ) : (
        <Table maxH="600px">
          <THead>
            <tr>
              {allColumns.filter(c => visibleColumns.includes(c.key)).map((col, idx, arr) => {
                const align = idx === 0 ? 'left' : (idx >= arr.length - 2) ? 'right' : 'center';
                return (
                  <th
                    key={col.key}
                    className={`text-center align-middle border-r border-slate-200 dark:border-slate-800 select-none font-sans ${dStyle}`}
                  >
                    <HeaderFilter 
                      label={col.label}
                      uniqueValues={uniqueValuesForCol[col.key]}
                      selectedValues={columnFilters[col.key] || []}
                      onChange={(selected) => setColumnFilters(prev => ({ ...prev, [col.key]: selected }))}
                      align={align}
                      onSort={(dir) => {
                        setSortKey(col.key);
                        setSortDir(dir);
                      }}
                      sortDir={sortKey === col.key ? sortDir : null}
                    >
                      {col.label}
                    </HeaderFilter>
                  </th>
                );
              })}
            </tr>
          </THead>
          <TBody>
            {paginated.map((m) => {
              const trans = stockTransitions[m.id] || { stockAnterior: 0, stockResultante: 0 };
              return (
                <tr key={m.id} className="hover:bg-primary-500/5 dark:hover:bg-primary-500/5 transition-colors">
                  {visibleColumns.includes('fechaHora') && (
                    <td className={`font-mono text-slate-600 dark:text-slate-400 border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                      {formatDisplay(m.fecha)}
                      <span className="text-[10px] text-slate-405 dark:text-slate-500 font-bold ml-1 font-mono">{m.hora}</span>
                    </td>
                  )}
                  {visibleColumns.includes('itemId') && (
                    <td className={`border-r border-slate-150 dark:border-slate-800 font-mono font-bold text-primary-500 ${dStyle}`}>{displayNoatumCode(itemsById[m.itemId])}</td>
                  )}
                  {visibleColumns.includes('descripcion') && (
                    <td className={`border-r border-slate-150 dark:border-slate-800 text-slate-800 dark:text-slate-205 font-semibold font-sans truncate ${dStyle}`} title={itemsById[m.itemId]?.descripcion || ''}>
                      {itemsById[m.itemId]?.descripcion || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('tipo') && (
                    <td className={`border-r border-slate-150 dark:border-slate-800 select-none text-center ${dStyle}`}>
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        m.tipo === 'Entrada' 
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-450 border border-emerald-500/20' 
                          : 'bg-rose-500/10 text-rose-700 dark:text-rose-455 border border-rose-500/20'
                      }`}>
                        {m.tipo === 'Entrada' ? <ArrowDownToLine size={11} /> : <ArrowUpFromLine size={11} />}
                        {m.tipo}
                      </span>
                    </td>
                  )}
                  {visibleColumns.includes('cantidad') && (
                    <td className={`text-right font-mono font-extrabold border-r border-slate-150 dark:border-slate-800 pr-4 ${dStyle} ${
                      m.tipo === 'Entrada' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'
                    }`}>
                      {m.tipo === 'Entrada' ? '' : '−'}{m.cantidad}
                    </td>
                  )}
                  {visibleColumns.includes('stockAnterior') && (
                    <td className={`border-r border-slate-150 dark:border-slate-800 font-mono text-right text-slate-500 dark:text-slate-400 pr-4 ${dStyle}`}>{trans.stockAnterior}</td>
                  )}
                  {visibleColumns.includes('stockResultante') && (
                    <td className={`border-r border-slate-150 dark:border-slate-800 font-mono font-extrabold ${dStyle}`}>
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        trans.stockResultante <= 0
                          ? 'bg-red-500/10 text-red-650 dark:text-red-400 border border-red-500/20'
                          : trans.stockResultante <= threshold
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20'
                          : 'bg-green-500/10 text-green-650 dark:text-green-400 border border-green-500/20'
                      }`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${
                          trans.stockResultante <= 0
                            ? 'bg-red-500'
                            : trans.stockResultante <= threshold
                            ? 'bg-amber-500'
                            : 'bg-green-500'
                        }`} />
                        {trans.stockResultante}
                      </span>
                    </td>
                  )}
                  {visibleColumns.includes('detalle') && (
                    <td className={`border-r border-slate-150 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-medium font-sans truncate ${dStyle}`} title={m.detalle}>
                      {m.detalle || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('usuario') && (
                    <td className={`text-slate-600 dark:text-slate-400 font-medium font-sans truncate ${dStyle}`} title={m.usuario}>{m.usuario}</td>
                  )}
                </tr>
              );
            })}
          </TBody>
        </Table>
      )}

      {/* Controles de Paginación */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-4 mt-4 select-none">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Página <strong>{currentPage}</strong> de <strong>{totalPages}</strong> ({filtered.length} movimientos)
          </span>
          <div className="flex gap-2">
            <Button 
              variant="secondary" 
              size="sm" 
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
            >
              Anterior
            </Button>
            <Button 
              variant="secondary" 
              size="sm" 
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(MovimientosView);
