import React, { useState, useMemo, useEffect } from 'react';
import { displayNoatumCode, formatDisplay, todayISO, fuzzyIncludes } from '@/lib/helpers';
import { Search, MapPin, ClipboardCheck, AlertTriangle, Clock, CheckCircle, Settings, ArrowDownToLine, ChevronRight, History } from 'lucide-react';
import { useDebouncedValue } from '@/lib/hooks';
import SearchInput from '@/components/ui/SearchInput';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import ProtocolBadge from '@/components/ui/ProtocolBadge';
import Card from '@/components/ui/Card';
import Table, { THead, TBody } from '@/components/ui/Table';
import Badge from '@/components/ui/Badge';
import EjecucionFormModal from './EjecucionFormModal';
import PreservacionHistorialModal from './PreservacionHistorialModal';
import PageHeader from '@/components/ui/PageHeader';
import ColumnSelector from '@/components/ui/ColumnSelector';
import HeaderFilter from '@/components/ui/HeaderFilter';

const STATUS_ORDER = ['Atrasado', 'Próximo', 'En Plazo'];

export default function PreservacionView({
  ejecuciones = [],
  items = [],
  statuses = [],
  catalogos,
  onAddEjecucion,
  prefillItemId,
  clearPrefill,
  user,
  customHeaders = {},
  onOpenHeadersConfig,
  exportToExcel,
  validaciones = [],
  refreshData,
  showToast
}) {
  const [searchDraft, setSearchDraft] = useState('');
  const query = useDebouncedValue(searchDraft, 250);

  const [filterEstado, setFilterEstado] = useState('Todos');
  const [filterProtocolo, setFilterProtocolo] = useState('Todos');
  const [filterUbicacion, setFilterUbicacion] = useState('Todos');
  const [filterFrecuencia, setFilterFrecuencia] = useState('Todos');
  const [filterFecha, setFilterFecha] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [historialItemId, setHistorialItemId] = useState(null);

  const [mounted, setMounted] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState([
    'codigoNoatum',
    'articuloEtiqueta',
    'descripcion',
    'ubicacion',
    'tipoResguardo',
    'fechaUltimo',
    'fechaProxima',
    'estado'
  ]);

  const [sortKey, setSortKey] = useState('fechaProxima');
  const [sortDir, setSortDir] = useState('asc');
  const [columnFilters, setColumnFilters] = useState({});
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

  const todayStr = useMemo(() => todayISO(), []);

  useEffect(() => {
    if (prefillItemId) {
      setSelectedItemId(prefillItemId);
      setFormOpen(true);
    }
  }, [prefillItemId]);

  // Carga inicial de columnas visibles desde localStorage para consistencia de usuario
  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem('noatum_visible_cols_preservacion');
    if (stored) {
      try { setVisibleColumns(JSON.parse(stored)); } catch (err) {}
    }
  }, []);

  // Guardar configuración de columnas del usuario
  useEffect(() => {
    if (mounted) {
      localStorage.setItem('noatum_visible_cols_preservacion', JSON.stringify(visibleColumns));
    }
  }, [visibleColumns, mounted]);

  const allColumns = useMemo(() => [
    { key: 'codigoNoatum', label: customHeaders.id || "Código Noatum" },
    { key: 'articuloEtiqueta', label: customHeaders.itemCode || "Artículo / Etiqueta" },
    { key: 'descripcion', label: customHeaders.descripcion || "Descripción" },
    { key: 'ubicacion', label: customHeaders.ubicacion || "Ubicación" },
    { key: 'tipoResguardo', label: customHeaders.tipoResguardo || "Protocolo" },
    { key: 'fechaUltimo', label: customHeaders.ultimoCheck || "Último Check" },
    { key: 'fechaProxima', label: customHeaders.proximoCheck || "Próximo Check" },
    { key: 'estado', label: customHeaders.estadoPreservacion || "Estado" }
  ], [customHeaders]);

  const itemsConPrograma = useMemo(() => {
    return (statuses || []).filter((s) => s?.item?.tipoResguardo && s?.item?.frecuencia !== 'NO APLICA');
  }, [statuses]);

  const summaries = useMemo(() => {
    const counts = { enPlazo: 0, proximos: 0, vencidos: 0, realizadosHoy: 0 };
    itemsConPrograma.forEach((s) => {
      if (s.estado === 'En Plazo') counts.enPlazo++;
      else if (s.estado === 'Próximo') counts.proximos++;
      else if (s.estado === 'Atrasado') counts.vencidos++;
    });
    counts.realizadosHoy = ejecuciones.filter((e) => e.fecha === todayStr).length;
    return counts;
  }, [itemsConPrograma, ejecuciones, todayStr]);

  const uniqueValuesForCol = useMemo(() => {
    const keys = allColumns.map(c => c.key);
    const map = {};
    for (const key of keys) {
      const set = new Set();
      for (const s of itemsConPrograma) {
        let cellVal = '';
        if (key === 'codigoNoatum') cellVal = String(displayNoatumCode(s.item));
        else if (key === 'articuloEtiqueta') cellVal = `${s.item?.itemCode || ''} | ${s.item?.tag || ''}`;
        else if (key === 'descripcion') cellVal = String(s.item?.descripcion || '');
        else if (key === 'ubicacion') cellVal = String(s.item?.ubicacion || '');
        else if (key === 'tipoResguardo') cellVal = String(s.item?.tipoResguardo || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean).sort().join(', ') || '—';
        else if (key === 'fechaUltimo') cellVal = s.fechaUltimo ? formatDisplay(s.fechaUltimo) : '—';
        else if (key === 'fechaProxima') cellVal = s.fechaProxima ? formatDisplay(s.fechaProxima) : '—';
        else if (key === 'estado') cellVal = String(s.estado);
        else cellVal = String(s[key] || s.item?.[key] || '');
        
        set.add(cellVal);
      }
      map[key] = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return map;
  }, [itemsConPrograma, allColumns]);

  const filteredData = useMemo(() => {
    const q = query.trim();
    return itemsConPrograma.filter((s) => {
      if (q && !(
        fuzzyIncludes(displayNoatumCode(s.item), q) ||
        fuzzyIncludes(s.item?.itemCode, q) ||
        fuzzyIncludes(s.item?.tag, q) ||
        fuzzyIncludes(s.item?.descripcion, q) ||
        fuzzyIncludes(s.item?.proveedor, q) ||
        fuzzyIncludes(s.item?.ubicacion, q)
      )) return false;

      if (filterEstado !== 'Todos') {
        const targetEst = filterEstado === 'Vencido' ? 'Atrasado' : filterEstado;
        if (s.estado !== targetEst) return false;
      }
      if (filterProtocolo !== 'Todos') {
        if (!String(s.item?.tipoResguardo || '').includes(filterProtocolo)) return false;
      }
      if (filterUbicacion !== 'Todos' && s.item?.ubicacion !== filterUbicacion) return false;
      if (filterFrecuencia !== 'Todos' && s.item?.frecuencia !== filterFrecuencia) return false;
      if (filterFecha && s.fechaProxima !== filterFecha) return false;

      // Apply column-specific checklist filters
      for (const [key, selectedList] of Object.entries(columnFilters)) {
        if (!selectedList || selectedList.length === 0) continue;
        let cellVal = '';
        if (key === 'codigoNoatum') cellVal = String(displayNoatumCode(s.item));
        else if (key === 'articuloEtiqueta') cellVal = `${s.item?.itemCode || ''} | ${s.item?.tag || ''}`;
        else if (key === 'descripcion') cellVal = String(s.item?.descripcion || '');
        else if (key === 'ubicacion') cellVal = String(s.item?.ubicacion || '');
        else if (key === 'tipoResguardo') cellVal = String(s.item?.tipoResguardo || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean).sort().join(', ') || '—';
        else if (key === 'fechaUltimo') cellVal = s.fechaUltimo ? formatDisplay(s.fechaUltimo) : '—';
        else if (key === 'fechaProxima') cellVal = s.fechaProxima ? formatDisplay(s.fechaProxima) : '—';
        else if (key === 'estado') cellVal = String(s.estado);
        else cellVal = String(s[key] || s.item?.[key] || '');

        if (!selectedList.includes(cellVal)) return false;
      }

      return true;
    });
  }, [itemsConPrograma, query, filterEstado, filterProtocolo, filterUbicacion, filterFrecuencia, filterFecha, columnFilters]);

  // Algoritmo de ordenación nativa tipo Excel
  const sortedData = useMemo(() => {
    let list = [...filteredData];
    if (!sortKey) return list;

    const dir = sortDir === 'asc' ? 1 : -1;

    list.sort((a, b) => {
      let valA = '';
      let valB = '';

      if (sortKey === 'codigoNoatum') {
        valA = a.item?.codigoNoatum || '';
        valB = b.item?.codigoNoatum || '';
        return valA.localeCompare(valB, undefined, { numeric: true }) * dir;
      }
      
      if (sortKey === 'articuloEtiqueta') {
        valA = a.item?.itemCode || '';
        valB = b.item?.itemCode || '';
        return valA.localeCompare(valB) * dir;
      }

      if (sortKey === 'descripcion') {
        valA = a.item?.descripcion || '';
        valB = b.item?.descripcion || '';
        return valA.localeCompare(valB) * dir;
      }

      if (sortKey === 'ubicacion') {
        valA = a.item?.ubicacion || '';
        valB = b.item?.ubicacion || '';
        return valA.localeCompare(valB) * dir;
      }

      if (sortKey === 'tipoResguardo') {
        valA = String(a.item?.tipoResguardo || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean).sort().join(', ');
        valB = String(b.item?.tipoResguardo || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean).sort().join(', ');
        return valA.localeCompare(valB) * dir;
      }

      if (sortKey === 'fechaUltimo') {
        valA = a.fechaUltimo || '1970-01-01';
        valB = b.fechaUltimo || '1970-01-01';
        return valA.localeCompare(valB) * dir;
      }

      if (sortKey === 'fechaProxima') {
        valA = a.fechaProxima || '9999-12-31';
        valB = b.fechaProxima || '9999-12-31';
        return valA.localeCompare(valB) * dir;
      }

      if (sortKey === 'estado') {
        const idxA = STATUS_ORDER.indexOf(a.estado);
        const idxB = STATUS_ORDER.indexOf(b.estado);
        return (idxA - idxB) * dir;
      }

      return 0;
    });

    return list;
  }, [filteredData, sortKey, sortDir]);

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [query, filterUbicacion, filterEstado, filterProtocolo, filterFrecuencia, filterFecha]);

  const totalPages = Math.ceil(filteredData.length / pageSize) || 1;

  const paginatedData = useMemo(() => {
    return sortedData.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  }, [sortedData, currentPage]);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // Exportador de Excel nativo integrado
  const handleExport = () => {
    const activeCols = allColumns.filter(c => visibleColumns.includes(c.key));
    const headers = activeCols.map(c => c.label);
    const data = sortedData.map(s => activeCols.map(c => {
      if (c.key === 'codigoNoatum') return displayNoatumCode(s.item);
      if (c.key === 'articuloEtiqueta') return `Item: ${s.item?.itemCode || '—'} / TAG: ${s.item?.tag || '—'}`;
      if (c.key === 'descripcion') return s.item?.descripcion || '';
      if (c.key === 'ubicacion') return s.item?.ubicacion || '';
      if (c.key === 'tipoResguardo') return String(s.item?.tipoResguardo || '').split(',').map(x => x.trim().toUpperCase()).filter(Boolean).sort().join(', ');
      if (c.key === 'fechaUltimo') return formatDisplay(s.fechaUltimo);
      if (c.key === 'fechaProxima') return formatDisplay(s.fechaProxima);
      if (c.key === 'estado') return s.estado || '';
      return '';
    }));
    exportToExcel(data, "noatum_preservacion.xls", headers);
  };

  const handleOpenForm = (itemId) => {
    setSelectedItemId(itemId);
    setFormOpen(true);
  };

  const handleOpenHistorial = (itemId) => {
    setHistorialItemId(itemId);
  };

  const handleCloseHistorial = () => {
    setHistorialItemId(null);
  };

  const historialItem = useMemo(
    () => (historialItemId ? items.find((it) => it.id === historialItemId) : null),
    [items, historialItemId]
  );
  const ejecucionesDelHistorial = useMemo(
    () => (historialItemId ? ejecuciones.filter((e) => e.itemId === historialItemId) : []),
    [ejecuciones, historialItemId]
  );

  const handleCloseForm = () => {
    setFormOpen(false);
    setSelectedItemId(null);
    clearPrefill();
  };

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full">
      
      {/* CABECERA MAESTRA CON ACCIONES DE EXCEL */}
      <PageHeader
        eyebrow="Mantenimiento y preservación"
        title="Plan de Preservación"
        subtitle="Administra, planifica y registra los resguardos y actividades de preservación de los materiales de bodega."
        actions={
          <>
            <ColumnSelector columns={allColumns} visibleColumns={visibleColumns} onChange={setVisibleColumns} />
            <Button variant="secondary" size="md" icon={Settings} onClick={onOpenHeadersConfig}>Configurar tabla</Button>
            <Button variant="primary" size="md" icon={ArrowDownToLine} onClick={handleExport}>Exportar Excel</Button>
          </>
        }
      >
        {/* CARD CONTADORES */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card padding="p-4" className="bg-emerald-500/5 dark:bg-emerald-950/10 border-emerald-200 dark:border-emerald-900/30 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <CheckCircle size={16} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">En Plazo</p>
              <p className="font-mono text-base font-extrabold text-slate-800 dark:text-white leading-none mt-1">{summaries.enPlazo}</p>
            </div>
          </Card>
          <Card padding="p-4" className="bg-amber-500/5 dark:bg-amber-950/10 border-amber-200 dark:border-amber-900/30 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Clock size={16} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Próximos</p>
              <p className="font-mono text-base font-extrabold text-slate-800 dark:text-white leading-none mt-1">{summaries.proximos}</p>
            </div>
          </Card>
          <Card padding="p-4" className="bg-rose-500/5 dark:bg-rose-950/10 border-rose-200 dark:border-rose-900/30 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-600 shrink-0">
              <AlertTriangle size={16} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Vencidos</p>
              <p className="font-mono text-base font-extrabold text-slate-800 dark:text-white leading-none mt-1">{summaries.vencidos}</p>
            </div>
          </Card>
          <Card padding="p-4" className="bg-blue-500/5 dark:bg-blue-950/10 border-blue-200 dark:border-blue-900/30 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600 shrink-0">
              <ClipboardCheck size={16} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Realizados Hoy</p>
              <p className="font-mono text-base font-extrabold text-slate-800 dark:text-white leading-none mt-1">{summaries.realizadosHoy}</p>
            </div>
          </Card>
        </div>
      </PageHeader>

      {/* FILTROS */}
      <div className="flex flex-col gap-3">
        <SearchInput
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
          onClear={() => setSearchDraft('')}
          placeholder="Buscar por Código Noatum, Item Code, TAG, descripción, proveedor o ubicación…"
          className="w-full"
        />
        
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2 bg-white dark:bg-slate-900 p-3 rounded-md border-2 border-slate-300 dark:border-slate-700">
          <div>
            <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">Estado</label>
            <select value={filterEstado} onChange={(e) => setFilterEstado(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs px-2.5 py-1.5 outline-none font-semibold text-slate-700 dark:text-slate-300">
              <option value="Todos">Todos</option>
              <option value="En Plazo">En Plazo</option>
              <option value="Próximo">Próximo</option>
              <option value="Vencido">Vencido</option>
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">Protocolo</label>
            <select value={filterProtocolo} onChange={(e) => setFilterProtocolo(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs px-2.5 py-1.5 outline-none font-semibold text-slate-700 dark:text-slate-300">
              <option value="Todos">Todos</option>
              <option value="L">L - Limpieza</option>
              <option value="G">G - Giro de eje</option>
              <option value="C">C - Conexión Heater</option>
              <option value="I">I - Inspección visual</option>
              <option value="M">M - Medición de aislación</option>
              <option value="R">R - Resguardo</option>
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">Ubicación</label>
            <select value={filterUbicacion} onChange={(e) => setFilterUbicacion(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs px-2.5 py-1.5 outline-none font-semibold text-slate-700 dark:text-slate-300">
              <option value="Todos">Todos</option>
              {catalogos.ubicaciones?.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">Frecuencia</label>
            <select value={filterFrecuencia} onChange={(e) => setFilterFrecuencia(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs px-2.5 py-1.5 outline-none font-semibold text-slate-700 dark:text-slate-300">
              <option value="Todos">Todos</option>
              <option value="7 días">7 días</option>
              <option value="15 días">15 días</option>
              <option value="30 días">30 días</option>
              <option value="45 días">45 días</option>
              <option value="60 días">60 días</option>
              <option value="180 días">180 días</option>
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">Próxima Fecha</label>
            <input type="date" value={filterFecha} onChange={(e) => setFilterFecha(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs px-2 py-1 outline-none font-semibold text-slate-700 dark:text-slate-300"/>
          </div>
        </div>
      </div>

      {/* DETALLE TABLA / CARDS */}
      {sortedData.length === 0 ? (
        <EmptyState icon={Search} title="Sin resultados" subtitle="No hay materiales activos que coincidan con los filtros aplicados." />
      ) : (
        <>
          {/* Contenedor flexible responsivo con scroll horizontal integrado */}
          <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E0E0F] shadow-premium scrollbar-thin">
            <Table className="min-w-[1400px] w-full border-0 shadow-none rounded-none" maxH="650px">
              <THead>
                <tr>
                  {allColumns.filter(c => visibleColumns.includes(c.key)).map((col, idx, arr) => {
                    const colWidths = {
                      codigoNoatum: 'w-[180px] min-w-[180px]',
                      articuloEtiqueta: 'w-[180px] min-w-[180px]',
                      descripcion: 'w-[380px] min-w-[380px]',
                      ubicacion: 'w-[160px] min-w-[160px]',
                      tipoResguardo: 'w-[150px] min-w-[150px] text-center',
                      fechaUltimo: 'w-[160px] min-w-[160px]',
                      fechaProxima: 'w-[160px] min-w-[160px]',
                      estado: 'w-[130px] min-w-[130px] text-center'
                    };
                    const align = idx === 0 ? 'left' : (idx >= arr.length - 2) ? 'right' : 'center';
                    return (
                      <th
                        key={col.key}
                        className={`whitespace-nowrap align-middle border-r border-slate-200 dark:border-slate-800 select-none ${colWidths[col.key] || ''}`}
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
                  <th className="w-[170px] min-w-[170px] text-right whitespace-nowrap align-middle">Acción</th>
                </tr>
              </THead>
              <TBody>
                {paginatedData.map((s) => (
                  <tr key={s.item?.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors duration-150">
                    
                    {visibleColumns.includes('codigoNoatum') && (
                      <td className={`font-mono font-bold whitespace-nowrap align-middle text-slate-800 dark:text-slate-200 select-all border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                        {displayNoatumCode(s.item)}
                      </td>
                    )}
                    
                    {visibleColumns.includes('articuloEtiqueta') && (
                      <td className={`whitespace-nowrap align-middle border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                        <div className="font-mono font-bold text-slate-400 dark:text-slate-500 leading-none">{s.item?.itemCode || '—'}</div>
                        <div className="font-mono font-bold text-blue-500 mt-1.5">{s.item?.tag || '—'}</div>
                      </td>
                    )}
                    
                    {visibleColumns.includes('descripcion') && (
                      <td className={`min-w-[350px] max-w-[480px] whitespace-normal break-words align-middle text-slate-700 dark:text-slate-300 border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                        {s.item?.descripcion}
                      </td>
                    )}
                    
                    {visibleColumns.includes('ubicacion') && (
                      <td className={`whitespace-nowrap align-middle border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                        <span className="flex items-center gap-1.5 justify-center">
                          <MapPin size={13} className="text-slate-400 shrink-0" /> {s.item?.ubicacion || '—'}
                        </span>
                      </td>
                    )}
                    
                    {visibleColumns.includes('tipoResguardo') && (
                      <td className={`status-cell whitespace-nowrap align-middle border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                        <span className="font-mono font-bold tracking-widest text-slate-800 dark:text-slate-200 select-all">
                          {String(s.item?.tipoResguardo || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean).sort().join(', ') || '—'}
                        </span>
                      </td>
                    )}
                    
                    {visibleColumns.includes('fechaUltimo') && (
                      <td className={`font-mono font-bold whitespace-nowrap align-middle text-slate-400 dark:text-slate-500 border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                        {formatDisplay(s.fechaUltimo)}
                      </td>
                    )}
                    
                    {visibleColumns.includes('fechaProxima') && (
                      <td className={`font-mono font-bold whitespace-nowrap align-middle text-slate-800 dark:text-slate-200 border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                        {formatDisplay(s.fechaProxima)}
                      </td>
                    )}
                    
                    {visibleColumns.includes('estado') && (
                      <td className={`status-cell whitespace-nowrap align-middle border-r border-slate-150 dark:border-slate-800 ${dStyle}`}>
                        <Badge status={s.estado} />
                      </td>
                    )}

                    <td className={`status-cell text-right whitespace-nowrap align-middle ${dStyle}`}>
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={History}
                          onClick={() => handleOpenHistorial(s.item?.id)}
                          aria-label={`Ver historial y evidencias de ${s.item?.descripcion}`}
                        >
                          Ver
                        </Button>
                        <Button size="sm" onClick={() => handleOpenForm(s.item?.id)}>Registrar</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </TBody>
            </Table>
          </div>

          {/* MÓVIL CARD LAYOUT */}
          <div className="block md:hidden space-y-3">
            {paginatedData.map((s) => (
              <Card key={s.item?.id} padding="p-4" className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-850 pb-2">
                  <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">{displayNoatumCode(s.item)}</span>
                  <Badge status={s.estado} />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">{s.item?.descripcion}</p>
                  <p className="text-xs font-mono text-slate-400 dark:text-slate-500">Code: {s.item?.itemCode || '—'} · TAG: {s.item?.tag || '—'}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[9px] uppercase font-bold">Ubicación</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{s.item?.ubicacion || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[9px] uppercase font-bold">Frecuencia</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{s.item?.frecuencia || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[9px] uppercase font-bold">Último check</span>
                    <span className="font-mono text-xs font-bold text-slate-550 dark:text-slate-400">{formatDisplay(s.fechaUltimo)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[9px] uppercase font-bold">Próximo check</span>
                    <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">{formatDisplay(s.fechaProxima)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 py-1 border-t border-slate-100 dark:border-slate-850 pt-2 items-center justify-between">
                  <div className="text-left">
                    <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">Protocolo</span>
                    <span className="font-mono text-xs font-bold tracking-widest text-slate-800 dark:text-slate-200">
                      {String(s.item?.tipoResguardo || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean).sort().join(', ') || '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={History}
                      onClick={() => handleOpenHistorial(s.item?.id)}
                      aria-label={`Ver historial y evidencias de ${s.item?.descripcion}`}
                    >
                      Ver
                    </Button>
                    <Button size="sm" onClick={() => handleOpenForm(s.item?.id)}>Registrar</Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* Controles de Paginación */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-4 mt-4 select-none">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-sans">
                Página <strong>{currentPage}</strong> de <strong>{totalPages}</strong> ({filteredData.length} ítems)
              </span>
              <div className="flex gap-2 font-sans">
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
        </>
      )}

      {formOpen && selectedItemId && (
        <EjecucionFormModal
          open={formOpen}
          onClose={handleCloseForm}
          items={items}
          catalogos={catalogos}
          prefillItemId={selectedItemId}
          today={todayStr}
          validaciones={validaciones}
          onSave={(data) => {
            onAddEjecucion({ ...data, usuario: user?.name });
            handleCloseForm();
          }}
        />
      )}

      <PreservacionHistorialModal
        open={!!historialItemId}
        onClose={handleCloseHistorial}
        item={historialItem}
        ejecuciones={ejecucionesDelHistorial}
        user={user}
        onEvidenceChange={refreshData}
        showToast={showToast}
      />
    </div>
  );
}