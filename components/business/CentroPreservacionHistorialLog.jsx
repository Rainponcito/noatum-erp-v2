import React, { useState, useEffect, useCallback } from 'react';
import { History, RotateCcw, FilePlus2, FileEdit, Hash, RefreshCcw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { displayNoatumCode, fuzzyIncludes } from '@/lib/helpers';
import Panel from '@/components/ui/Panel';
import SearchInput from '@/components/ui/SearchInput';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { protocolosService } from '@/lib/services/protocolosService';

const TIPO_ICON = {
  CREACION: FilePlus2,
  EDICION_ENCABEZADO: FileEdit,
  EDICION_NUMERO: Hash,
  REAPERTURA: RefreshCcw,
  FINALIZACION: CheckCircle2,
  CALIBRACION_VENCIDA_AUTORIZADA: AlertTriangle,
};

const TIPO_COLOR = {
  CREACION: 'text-slate-500 dark:text-slate-400',
  EDICION_ENCABEZADO: 'text-blue-600 dark:text-blue-400',
  EDICION_NUMERO: 'text-blue-600 dark:text-blue-400',
  REAPERTURA: 'text-amber-600 dark:text-amber-400',
  FINALIZACION: 'text-emerald-600 dark:text-emerald-400',
  CALIBRACION_VENCIDA_AUTORIZADA: 'text-rose-600 dark:text-rose-400',
};

function formatFechaHora(fecha, hora) {
  if (!fecha) return '—';
  return hora ? `${fecha} ${hora.slice(0, 5)}` : fecha;
}

// Log general de Preservación: todos los movimientos (creación, edición
// de encabezado/número, reapertura, finalización, autorización de
// calibración vencida) de todos los protocolos, en una sola línea de
// tiempo — antes "Historial" solo mostraba ejecuciones sueltas y el resto
// de estos eventos se guardaba en protocolo_historial pero nunca se veía
// en ningún lado.
export default function CentroPreservacionHistorialLog({ showToast }) {
  const [entradas, setEntradas] = useState(null);
  const [query, setQuery] = useState('');

  const cargar = useCallback(async () => {
    try {
      const data = await protocolosService.historialGeneral({ limit: 300 });
      setEntradas(data);
    } catch (err) {
      showToast?.(err.message || 'No se pudo cargar el historial.', 'error');
      setEntradas([]);
    }
  }, [showToast]);

  useEffect(() => { cargar(); }, [cargar]);

  const filtered = query
    ? (entradas || []).filter((e) =>
        fuzzyIncludes(e.tipoLabel, query) ||
        fuzzyIncludes(e.usuario, query) ||
        fuzzyIncludes(e.numeroProtocolo, query) ||
        fuzzyIncludes(e.item?.descripcion, query) ||
        fuzzyIncludes(e.item?.tag, query) ||
        (e.item && fuzzyIncludes(displayNoatumCode(e.item), query)))
    : entradas || [];

  return (
    <Panel
      title="Historial"
      subtitle="Todos los movimientos de Preservación: creación, edición, reapertura, finalización y autorizaciones"
      actions={<Button variant="ghost" size="sm" icon={RotateCcw} onClick={cargar}>Actualizar</Button>}
    >
      <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery('')} placeholder="Buscar por material, usuario, número de protocolo…" className="w-full max-w-lg mb-4" />

      {entradas === null ? (
        <p className="py-8 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">Cargando…</p>
      ) : filtered.length === 0 ? (
        <EmptyState icon={History} title="Sin movimientos registrados" />
      ) : (
        <ul className="divide-y-2 divide-slate-200 dark:divide-slate-800 max-h-[600px] overflow-y-auto overflow-x-hidden pr-4 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable]">
          {filtered.map((e) => {
            const Icon = TIPO_ICON[e.tipo] || History;
            return (
              <li key={e.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-3">
                <Icon size={16} className={`mt-0.5 shrink-0 ${TIPO_COLOR[e.tipo] || 'text-slate-500 dark:text-slate-400'}`} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200 break-words">
                    {e.tipoLabel}
                    {e.numeroProtocolo && <span className="ml-1.5 font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">{e.numeroProtocolo}</span>}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                    {e.item ? (<>{displayNoatumCode(e.item)} — {e.item.descripcion}</>) : 'Material no disponible'}
                  </p>
                  {e.motivo && <p className="text-xs italic text-slate-450 dark:text-slate-500 mt-0.5 break-words">{e.motivo}</p>}
                </div>
                <div className="shrink-0 text-left sm:text-right pl-[25px] sm:pl-0">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">{formatFechaHora(e.fecha, e.hora)}</p>
                  {e.usuario && <p className="text-[11px] text-slate-450 dark:text-slate-500">{e.usuario}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
