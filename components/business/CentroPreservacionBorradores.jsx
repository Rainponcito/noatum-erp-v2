import React, { useState, useEffect, useCallback } from 'react';
import { FileEdit, BookOpen, RotateCcw } from 'lucide-react';
import { displayNoatumCode, fuzzyIncludes } from '@/lib/helpers';
import Panel from '@/components/ui/Panel';
import SearchInput from '@/components/ui/SearchInput';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { protocolosService } from '@/lib/services/protocolosService';

const ESTADO_LABEL = {
  BORRADOR: 'Borrador',
  EN_PROCESO: 'En proceso',
  REABIERTO: 'Reabierto',
};

const ESTADO_STYLE = {
  BORRADOR: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
  EN_PROCESO: 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700',
  REABIERTO: 'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700',
};

function formatFechaHora(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

// Protocolos sin terminar (BORRADOR / EN_PROCESO / REABIERTO), en un solo
// lugar y cruzando todos los materiales — antes no había forma de saber
// qué protocolos quedaron a medio hacer sin recorrer material por
// material. "Continuar" reabre el mismo protocolo (ProtocoloDigitalModal
// ya retoma el BORRADOR/EN_PROCESO/REABIERTO existente del material en
// vez de crear uno nuevo).
export default function CentroPreservacionBorradores({ items = [], onIniciarProtocolo, showToast, onCountsChange }) {
  const [protocolos, setProtocolos] = useState(null);
  const [query, setQuery] = useState('');

  const cargar = useCallback(async () => {
    try {
      const data = await protocolosService.listar({ estado: ['BORRADOR', 'EN_PROCESO', 'REABIERTO'] });
      setProtocolos(data);
      onCountsChange?.();
    } catch (err) {
      showToast?.(err.message || 'No se pudieron cargar los borradores.', 'error');
      setProtocolos([]);
    }
  }, [onCountsChange, showToast]);

  useEffect(() => { cargar(); }, [cargar]);

  const itemsById = new Map(items.map((it) => [it.id, it]));
  const filas = (protocolos || [])
    .map((p) => ({ protocolo: p, item: itemsById.get(p.item_id) }))
    .filter((f) => f.item);

  const filtered = query
    ? filas.filter(({ item, protocolo }) =>
        fuzzyIncludes(displayNoatumCode(item), query) ||
        fuzzyIncludes(item.tag, query) ||
        fuzzyIncludes(item.descripcion, query) ||
        fuzzyIncludes(protocolo.numero_protocolo, query))
    : filas;

  return (
    <Panel
      title="Borradores"
      subtitle="Protocolos empezados y todavía sin finalizar, de cualquier material"
      actions={<Button variant="ghost" size="sm" icon={RotateCcw} onClick={cargar}>Actualizar</Button>}
    >
      <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery('')} placeholder="Buscar por material, TAG o número de protocolo…" className="w-full max-w-lg mb-4" />

      {protocolos === null ? (
        <p className="py-8 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">Cargando…</p>
      ) : filtered.length === 0 ? (
        <EmptyState icon={FileEdit} title="Sin borradores pendientes" subtitle="Todos los protocolos empezados ya están finalizados." />
      ) : (
        <ul className="divide-y-2 divide-slate-200 dark:divide-slate-800 max-h-[500px] overflow-y-auto pr-4 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable]">
          {filtered.map(({ protocolo, item }) => (
            <li key={protocolo.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200">
                    <span className="font-mono">{displayNoatumCode(item)}</span> — {item.descripcion}
                  </p>
                  <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${ESTADO_STYLE[protocolo.estado] || ESTADO_STYLE.BORRADOR}`}>
                    {ESTADO_LABEL[protocolo.estado] || protocolo.estado}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {protocolo.numero_protocolo} · Última actividad {formatFechaHora(protocolo.updated_at)}
                  {protocolo.usuario_actualizacion ? ` por ${protocolo.usuario_actualizacion}` : ''}
                </p>
              </div>
              <Button size="sm" variant="primary" icon={BookOpen} onClick={() => onIniciarProtocolo?.(item.id)}>Continuar</Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
