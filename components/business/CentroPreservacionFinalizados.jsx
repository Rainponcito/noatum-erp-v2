import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownToLine, CheckCircle2, Filter, RotateCcw, Search } from 'lucide-react';
import { displayNoatumCode, fuzzyIncludes } from '@/lib/helpers';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import SearchInput from '@/components/ui/SearchInput';
import { protocolosService } from '@/lib/services/protocolosService';

const COLUMNS = [
  { key: 'numero', label: 'N° PROTOCOLO', width: 112, align: 'center' },
  { key: 'descripcion', label: 'DESCRIPCION', width: 270, align: 'left' },
  { key: 'proveedor', label: 'PROVEEDOR', width: 104, align: 'center' },
  { key: 'tag', label: 'ID / TAG', width: 126, align: 'left' },
  { key: 'frecuencia', label: 'FRECUENCIA (DIAS)', width: 104, align: 'center' },
  { key: 'tipoResguardo', label: 'TIPO DE RESGUARDO', width: 216, align: 'left' },
  { key: 'fecha', label: 'FECHA EJECUCION', width: 104, align: 'center' },
  { key: 'estado', label: 'ESTADO', width: 84, align: 'center' },
  { key: 'turno', label: 'TURNO', width: 70, align: 'center' },
  { key: 'observacion', label: 'OBSERVACION DE EQUIPAMIENTO', width: 306, align: 'left' },
];

const STORAGE_KEY = 'noatum_protocolos_finalizados_edits';

function upper(value) {
  return String(value ?? '').toLocaleUpperCase('es-CL');
}

function escapeExcelHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(value) {
  if (!value) return '—';
  const date = String(value).slice(0, 10);
  const [y, m, d] = date.split('-');
  if (!y || !m || !d) return date;
  return `${d}-${m}-${String(y).slice(2)}`;
}

function frecuenciaDias(protocolo, item) {
  const raw = protocolo.datos_generales?.frecuencia || item?.frecuencia || '';
  const match = String(raw).match(/\d+/);
  return match?.[0] || raw || '—';
}

function rowValue(row, key) {
  const { protocolo, item } = row;
  if (key === 'numero') return protocolo.numero_protocolo || '—';
  if (key === 'descripcion') return protocolo.identificacion?.nombreEquipo || item?.descripcion || '—';
  if (key === 'proveedor') return protocolo.proveedor || item?.proveedor || '—';
  if (key === 'tag') return protocolo.tag || item?.tag || protocolo.item_code || item?.itemCode || '—';
  if (key === 'frecuencia') return frecuenciaDias(protocolo, item);
  if (key === 'tipoResguardo') return item?.tipoResguardo || protocolo.datos_generales?.tipoMantenimiento || '—';
  if (key === 'fecha') return formatDate(protocolo.finalizado_en || protocolo.updated_at || protocolo.fecha_trabajo);
  if (key === 'estado') return 'OK';
  if (key === 'turno') return protocolo.datos_generales?.turno || 'B';
  if (key === 'observacion') return protocolo.observaciones || 'Protocolizado';
  return '';
}

function displayValue(row, key, overrides = {}) {
  const override = overrides[`${row.protocolo.id}:${key}`];
  return upper(override ?? rowValue(row, key));
}

function exportProtocolosExcel(rows, overrides) {
  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Protocolos</x:Name><x:WorksheetOptions><x:FreezePanes/><x:FrozenNoSplit/><x:SplitHorizontal>1</x:SplitHorizontal><x:TopRowBottomPane>1</x:TopRowBottomPane><x:ActivePane>2</x:ActivePane><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
      <style>
        table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; }
        th { background:#176783; color:#ffffff; border:1px solid #0f172a; padding:6px 4px; font-size:12px; font-weight:700; text-align:center; }
        td { border:1px solid #0f172a; padding:3px 4px; font-size:12px; color:#000000; }
        .alt { background:#c8edf7; }
        .ok { font-weight:700; text-align:center; }
        .filter { float:right; display:inline-block; background:#eef2f7; color:#334155; border:1px solid #94a3b8; padding:0 3px; margin-left:4px; font-size:10px; }
      </style>
    </head>
    <body>
      <table>
        <colgroup>${COLUMNS.map((col) => `<col style="width:${col.width}px" />`).join('')}</colgroup>
        <tr>${COLUMNS.map((col) => `<th>${escapeExcelHtml(col.label)}<span class="filter">▼</span></th>`).join('')}</tr>
        ${rows.map((row, idx) => `
          <tr class="${idx % 2 === 0 ? 'alt' : ''}">
            ${COLUMNS.map((col) => {
              const align = col.align === 'left' ? 'left' : 'center';
              const extra = col.key === 'numero' || col.key === 'estado' ? 'font-weight:700;' : '';
              return `<td style="text-align:${align};${extra}">${escapeExcelHtml(displayValue(row, col.key, overrides))}</td>`;
            }).join('')}
          </tr>
        `).join('')}
      </table>
    </body>
    </html>
  `;
  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'noatum_protocolos_finalizados.xls';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function CentroPreservacionFinalizados({ items = [], showToast, onCountsChange }) {
  const [protocolos, setProtocolos] = useState(null);
  const [query, setQuery] = useState('');
  const [overrides, setOverrides] = useState({});
  const [columnFilters, setColumnFilters] = useState({});
  const [openFilter, setOpenFilter] = useState(null);
  const [filterSearch, setFilterSearch] = useState('');
  const filterButtonRefs = useRef({});

  useEffect(() => {
    try {
      setOverrides(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'));
    } catch {
      setOverrides({});
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  }, [overrides]);

  const cargar = useCallback(async () => {
    try {
      const data = await protocolosService.listar({ estado: ['FINALIZADO', 'APROBADO'] });
      setProtocolos(data || []);
      onCountsChange?.();
    } catch (err) {
      showToast?.(err.message || 'No se pudieron cargar los protocolos finalizados.', 'error');
      setProtocolos([]);
    }
  }, [onCountsChange, showToast]);

  useEffect(() => { cargar(); }, [cargar]);

  const rows = useMemo(() => {
    const itemsById = new Map(items.map((item) => [item.id, item]));
    return (protocolos || [])
      .map((protocolo) => ({ protocolo, item: itemsById.get(protocolo.item_id) }))
      .filter((row) => row.item)
      .sort((a, b) => String(b.protocolo.finalizado_en || b.protocolo.updated_at || '').localeCompare(String(a.protocolo.finalizado_en || a.protocolo.updated_at || '')));
  }, [protocolos, items]);

  const uniqueValues = useMemo(() => {
    const map = {};
    for (const col of COLUMNS) {
      map[col.key] = Array.from(new Set(rows.map((row) => displayValue(row, col.key, overrides))))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return map;
  }, [rows, overrides]);

  const filtered = useMemo(() => {
    const q = query.trim();
    return rows.filter((row) => {
      for (const [key, selected] of Object.entries(columnFilters)) {
        if (selected?.length && !selected.includes(displayValue(row, key, overrides))) return false;
      }
      if (!q) return true;
      return COLUMNS.some((col) => fuzzyIncludes(displayValue(row, col.key, overrides), q)) || fuzzyIncludes(displayNoatumCode(row.item), q);
    });
  }, [rows, query, overrides, columnFilters]);

  const handleEdit = (row, key, value) => {
    const next = upper(value).trim();
    setOverrides((prev) => ({ ...prev, [`${row.protocolo.id}:${key}`]: next }));
  };

  const materialesUnicos = new Set(rows.map((row) => row.item.id)).size;
  const activeFilterCount = Object.values(columnFilters).filter((values) => values?.length).length;
  const openFilterButton = openFilter ? filterButtonRefs.current[openFilter] : null;
  const openFilterRect = openFilterButton?.getBoundingClientRect?.();
  const openFilterCol = openFilter ? COLUMNS.find((col) => col.key === openFilter) : null;
  const openFilterValues = openFilterCol ? uniqueValues[openFilterCol.key] || [] : [];
  const openFilterSelected = openFilterCol
    ? (columnFilters[openFilterCol.key]?.length ? columnFilters[openFilterCol.key] : openFilterValues)
    : [];
  const openFilterSearchedValues = openFilterValues.filter((value) => fuzzyIncludes(value, filterSearch));

  const toggleFilterValue = (key, value) => {
    setColumnFilters((prev) => {
      const all = uniqueValues[key] || [];
      const current = prev[key]?.length ? prev[key] : all;
      const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
      return { ...prev, [key]: next.length === all.length ? [] : next };
    });
  };

  const clearColumnFilter = (key) => setColumnFilters((prev) => ({ ...prev, [key]: [] }));

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-450 dark:text-slate-500">Control historico</p>
            <h2 className="text-lg font-black text-slate-950 dark:text-white">Protocolos finalizados</h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{filtered.length} de {rows.length} protocolos · {materialesUnicos} materiales con historial{activeFilterCount ? ` · ${activeFilterCount} filtro(s)` : ''}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery('')} placeholder="Buscar protocolo, material, TAG..." className="w-full sm:w-80" />
            <Button variant="secondary" size="sm" icon={RotateCcw} onClick={cargar}>Actualizar</Button>
            <Button variant="primary" size="sm" icon={ArrowDownToLine} onClick={() => exportProtocolosExcel(filtered, overrides)} disabled={!filtered.length}>Exportar Excel</Button>
          </div>
        </div>
      </div>

      {protocolos === null ? (
        <p className="py-8 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">Cargando protocolos finalizados...</p>
      ) : filtered.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Sin protocolos finalizados" subtitle="Cuando se finalice un protocolo aparecera en este control historico." />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="max-h-[66vh] overflow-auto scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent dark:scrollbar-thumb-slate-700">
            <table className="min-w-[1390px] w-full border-collapse text-xs text-slate-950 dark:text-slate-100">
              <colgroup>{COLUMNS.map((col) => <col key={col.key} style={{ width: col.width }} />)}</colgroup>
              <thead className="sticky top-0 z-10">
                <tr>{COLUMNS.map((col) => {
                  const active = Boolean(columnFilters[col.key]?.length);
                  return (
                  <th key={col.key} className="border border-slate-900 bg-[#176783] px-2 py-2 text-center font-black text-white">
                    <button
                      type="button"
                      ref={(node) => { if (node) filterButtonRefs.current[col.key] = node; }}
                      onClick={(e) => {
                        setOpenFilter(openFilter === col.key ? null : col.key);
                        setFilterSearch('');
                      }}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <span className="min-w-0 flex-1 whitespace-normal break-words text-center leading-tight">{col.label}</span>
                      <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[10px] ${active ? 'border-white bg-white text-[#176783]' : 'border-slate-300 bg-slate-100 text-slate-600'}`}>
                        <Filter size={12} />
                      </span>
                    </button>
                  </th>
                );})}</tr>
              </thead>
              <tbody>
                {filtered.map((row, idx) => (
                  <tr key={row.protocolo.id} className={idx % 2 === 0 ? 'bg-cyan-100/70 dark:bg-cyan-950/20' : 'bg-white dark:bg-slate-950'}>
                    {COLUMNS.map((col) => (
                      <td key={col.key} className={`border border-slate-900 px-1.5 py-1 ${col.align === 'left' ? 'text-left' : 'text-center'} ${['numero', 'estado'].includes(col.key) ? 'font-black' : 'font-semibold'}`}>
                        <span
                          contentEditable
                          suppressContentEditableWarning
                          onBlur={(e) => handleEdit(row, col.key, e.currentTarget.textContent)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              e.currentTarget.blur();
                            }
                          }}
                          className="block min-h-4 cursor-text outline-none focus:bg-yellow-100 focus:ring-2 focus:ring-yellow-400 dark:focus:bg-yellow-900/40"
                        >
                          {displayValue(row, col.key, overrides)}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {openFilter && openFilterCol && createPortal(
        <div
          className="fixed z-[9999] w-64 rounded-lg border border-slate-300 bg-white p-3 text-left text-xs text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          style={{
            top: (openFilterRect?.bottom || 0) + 6,
            left: Math.min(openFilterRect?.left || 8, window.innerWidth - 272),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-slate-500">Filtrar {openFilterCol.label}</p>
          <div className="relative mb-2">
            <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={filterSearch} onChange={(e) => setFilterSearch(e.target.value)} placeholder="Buscar..." className="w-full rounded border border-slate-250 bg-slate-50 py-1 pl-7 pr-2 text-xs outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900" autoFocus />
          </div>
          <div className="mb-2 flex gap-2 border-b border-slate-200 pb-2 text-[10px] font-bold dark:border-slate-800">
            <button type="button" className="text-blue-600 hover:underline" onClick={() => clearColumnFilter(openFilterCol.key)}>Mostrar todo</button>
            <button type="button" className="text-slate-500 hover:underline" onClick={() => setOpenFilter(null)}>Cerrar</button>
          </div>
          <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
            {openFilterSearchedValues.map((value) => (
              <label key={value} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
                <input type="checkbox" checked={openFilterSelected.includes(value)} onChange={() => toggleFilterValue(openFilterCol.key, value)} className="h-3 w-3 rounded border-slate-400" />
                <span className="truncate font-semibold">{value || '—'}</span>
              </label>
            ))}
            {openFilterSearchedValues.length === 0 && <p className="py-2 text-center text-[10px] text-slate-400">Sin resultados</p>}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
