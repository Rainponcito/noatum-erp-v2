import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { displayNoatumCode, fuzzyIncludes } from '@/lib/helpers';
import Panel from '@/components/ui/Panel';
import SearchInput from '@/components/ui/SearchInput';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import ProtocolBadge, { PROTOCOL_CONFIGS } from '@/components/ui/ProtocolBadge';
import ProtocoloDigitalModal from './ProtocoloDigitalModal';

// Punto de entrada al Protocolo Digital (arquitectura/prototipo, ver
// ProtocoloDigitalModal.jsx) desde cualquier material con preservación
// activa, más la tabla de referencia de nomenclatura de actividades ya
// usada en el resto del sistema (ProtocolBadge).
export default function CentroPreservacionProtocolos({ items = [], user, today, showToast }) {
  const [query, setQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);

  const requierePreservacion = items.filter((it) => (it.clasificacionPreservacion || 'PENDIENTE') === 'REQUIERE');
  const filtered = query
    ? requierePreservacion.filter((it) =>
        fuzzyIncludes(displayNoatumCode(it), query) ||
        fuzzyIncludes(it.itemCode, query) ||
        fuzzyIncludes(it.tag, query) ||
        fuzzyIncludes(it.descripcion, query))
    : requierePreservacion;

  return (
    <div className="space-y-5">
      <Panel title="Nomenclatura de actividades" subtitle="Referencia estándar usada en todos los protocolos">
        <div className="flex flex-wrap gap-3">
          {Object.entries(PROTOCOL_CONFIGS).map(([codigo]) => (
            <ProtocolBadge key={codigo} codigo={codigo} showName />
          ))}
        </div>
      </Panel>

      <Panel title="Protocolo Digital por material" subtitle="Abrir el libro digital de protocolo (prototipo navegable) para un material con preservación activa">
        <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery('')} placeholder="Buscar material…" className="w-full max-w-lg mb-4" />
        {filtered.length === 0 ? (
          <EmptyState icon={BookOpen} title="Sin materiales que requieran preservación" />
        ) : (
          <ul className="divide-y-2 divide-slate-200 dark:divide-slate-800 max-h-[400px] overflow-y-auto pr-3 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable]">
            {filtered.map((it) => (
              <li key={it.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200">
                    <span className="font-mono">{displayNoatumCode(it)}</span> — {it.descripcion}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{it.ubicacion || '—'}</p>
                </div>
                <Button size="sm" variant="primary" icon={BookOpen} onClick={() => setSelectedItem(it)}>Abrir protocolo</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {selectedItem && (
        <ProtocoloDigitalModal
          open
          onClose={() => setSelectedItem(null)}
          item={selectedItem}
          user={user}
          today={today}
          showToast={showToast}
        />
      )}
    </div>
  );
}
