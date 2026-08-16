import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  ShieldQuestion, PlayCircle, CheckCircle2, AlertTriangle, BookOpen, Camera, FileEdit, Boxes,
} from 'lucide-react';
import { computeStock, computeEstadoStock, todayISO, fuzzyIncludes, displayNoatumCode } from '@/lib/helpers';
import { useQuickActionContext } from '@/components/ui/QuickActionContext';

import CentroPreservacionResumen from './CentroPreservacionResumen';
import CentroPreservacionLista from './CentroPreservacionLista';
import CentroPreservacionProtocolos from './CentroPreservacionProtocolos';
import CentroPreservacionEvidencias from './CentroPreservacionEvidencias';
import CentroPreservacionBorradores from './CentroPreservacionBorradores';
import CentroPreservacionFinalizados from './CentroPreservacionFinalizados';
import PreservacionHistorialModal from './PreservacionHistorialModal';
import ItemDetailModal from './ItemDetailModal';
import ProtocoloDigitalModal from './ProtocoloDigitalModal';
import { clasificacionService } from '@/lib/services/clasificacionService';
import { protocolosService } from '@/lib/services/protocolosService';
import {
  PreservacionEnterpriseHeader,
  PreservacionFilterBar,
} from './preservacion/PreservacionEnterpriseShell';

const TABS = [
  { key: 'materiales', label: 'Materiales', icon: Boxes },
  { key: 'pendientes-clasificacion', label: 'Pendientes', icon: ShieldQuestion },
  { key: 'vencidos', label: 'Vencidos', icon: AlertTriangle },
  { key: 'en-proceso', label: 'En proceso', icon: PlayCircle },
  { key: 'borradores', label: 'Borradores', icon: FileEdit },
  { key: 'protocolos', label: 'Protocolos', icon: BookOpen },
  { key: 'evidencias', label: 'Evidencias', icon: Camera },
  { key: 'finalizados', label: 'Finalizados', icon: CheckCircle2 },
];

const WORK_TABS = TABS;

const TAB_COUNT_TONES = {
  'pendientes-clasificacion': 'bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/25 dark:bg-amber-500/15 dark:text-amber-300',
  'en-proceso': 'bg-blue-500/15 text-blue-700 ring-1 ring-blue-500/25 dark:bg-blue-500/15 dark:text-blue-300',
  finalizados: 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300',
  vencidos: 'bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-300',
};

// Centro de Preservación: reemplaza la pestaña simple de Preservación por
// un módulo con navegación interna propia. Reutiliza al máximo lo que ya
// existía y funcionaba: PreservacionView entero para "Historial",
// PreservacionHistorialModal y EjecucionFormModal para ver/registrar
// evidencias y chequeos, ItemDetailModal para la ficha del material.
// Todo sigue viviendo en la misma base de datos — este componente solo
// organiza la navegación y agrega la clasificación de preservación.
export default function CentroPreservacionView({
  initialTab,
  summaryOnly = false,
  ejecuciones = [],
  items = [],
  statuses = [],
  movimientos = [],
  catalogos,
  onEditItem,
  onPaintItems,
  onAjustarStock,
  onEditMovimiento,
  prefillItemId,
  clearPrefill,
  user,
  refreshData,
  showToast,
}) {
  const [activeTab, setActiveTab] = useState(prefillItemId ? 'en-proceso' : (initialTab || 'materiales'));

  // Reemplaza al FAB flotante y le da a Centro de Preservación el mismo
  // menú de mantener presionado que ya tienen Recepciones/Despachos — acá
  // vale más como atajo de navegación (no hay un "crear" genérico: todo
  // protocolo nace de un material puntual) que como acción de creación.
  const { setQuickAction, pendingKey, clearPendingQuickAction } = useQuickActionContext();
  useEffect(() => {
    setQuickAction({
      key: 'ejecuciones',
      actions: [
        { label: 'Ver vencidos', icon: AlertTriangle, tone: 'danger', onClick: () => setActiveTab('vencidos') },
        { label: 'Ver pendientes', icon: ShieldQuestion, tone: 'primary', onClick: () => setActiveTab('pendientes-clasificacion') },
      ],
    });
    return () => setQuickAction(null);
  }, [setQuickAction]);

  // El "+" de la hoja "Más" (para roles donde esta sección no está en la
  // fila principal) navega acá y pide esta acción antes de que el
  // componente exista — se dispara sola apenas monta.
  useEffect(() => {
    if (pendingKey === 'ejecuciones') {
      clearPendingQuickAction();
      setActiveTab('vencidos');
    }
  }, [pendingKey, clearPendingQuickAction]);
  const [protocoloItemId, setProtocoloItemId] = useState(prefillItemId || null);
  const [historialItemId, setHistorialItemId] = useState(null);
  const [fichaItemId, setFichaItemId] = useState(null);
  const [clasificacionOverrides, setClasificacionOverrides] = useState({});
  const [protocolCounts, setProtocolCounts] = useState({ borradores: 0, finalizados: 0 });
  const [globalFilters, setGlobalFilters] = useState({
    query: '', estado: '', protocolo: '', responsable: '', fecha: '', ubicacion: '', proyecto: '',
  });

  const today = useMemo(() => todayISO(), []);

  const fotoCountByItem = useMemo(() => {
    const map = {};
    for (const e of ejecuciones) {
      if (!e.itemId) continue;
      map[e.itemId] = (map[e.itemId] || 0) + (e.fotoCount || 0);
    }
    return map;
  }, [ejecuciones]);

  const rows = useMemo(
    () => statuses.map((s) => {
      const clasificacionOverride = clasificacionOverrides[s.item.id];
      const stockInfo = computeStock(s.item.id, movimientos);
      return {
        ...s,
        item: clasificacionOverride
          ? { ...s.item, clasificacionPreservacion: clasificacionOverride }
          : s.item,
        stockInfo,
        estadoStock: computeEstadoStock(stockInfo.actual, stockInfo.entradas),
        fotoCount: fotoCountByItem[s.item.id] || 0,
      };
    }),
    [statuses, movimientos, fotoCountByItem, clasificacionOverrides]
  );

  const ultimaEjecucionByItem = useMemo(() => {
    const map = {};
    for (const e of ejecuciones) {
      if (!e.itemId) continue;
      const prev = map[e.itemId];
      if (!prev || String(e.fecha || '').localeCompare(String(prev.fecha || '')) > 0) map[e.itemId] = e;
    }
    return map;
  }, [ejecuciones]);

  const filterOptions = useMemo(() => {
    const uniq = (values) => Array.from(new Set(values.map((v) => String(v || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
    return {
      estados: uniq(rows.map((r) => r.estado)),
      protocolos: uniq(rows.flatMap((r) => String(r.item?.tipoResguardo || '').split(',').map((v) => v.trim().toUpperCase()))),
      responsables: uniq(ejecuciones.map((e) => e.usuario)),
      ubicaciones: uniq(rows.map((r) => r.item?.ubicacion)),
      proyectos: uniq(rows.map((r) => r.item?.proyecto || r.item?.project || r.item?.cliente)),
    };
  }, [rows, ejecuciones]);

  const filteredRows = useMemo(() => {
    const f = globalFilters;
    return rows.filter((r) => {
      const it = r.item || {};
      const last = ultimaEjecucionByItem[it.id];
      const proyecto = it.proyecto || it.project || it.cliente || '';
      if (f.query && !(
        fuzzyIncludes(displayNoatumCode(it), f.query) ||
        fuzzyIncludes(it.itemCode, f.query) ||
        fuzzyIncludes(it.tag, f.query) ||
        fuzzyIncludes(it.descripcion, f.query) ||
        fuzzyIncludes(it.proveedor, f.query) ||
        fuzzyIncludes(it.ubicacion, f.query)
      )) return false;
      if (f.estado && r.estado !== f.estado) return false;
      if (f.protocolo && !String(it.tipoResguardo || '').toUpperCase().includes(f.protocolo)) return false;
      if (f.responsable && last?.usuario !== f.responsable) return false;
      if (f.fecha && r.fechaProxima !== f.fecha && r.fechaUltimo !== f.fecha && last?.fecha !== f.fecha) return false;
      if (f.ubicacion && it.ubicacion !== f.ubicacion) return false;
      if (f.proyecto && proyecto !== f.proyecto) return false;
      return true;
    });
  }, [rows, globalFilters, ultimaEjecucionByItem]);

  const buckets = useMemo(() => ({
    materiales: filteredRows,
    'pendientes-clasificacion': filteredRows.filter((r) => (r.item.clasificacionPreservacion || 'PENDIENTE') === 'PENDIENTE'),
    'en-proceso': filteredRows.filter((r) => r.item.clasificacionPreservacion === 'REQUIERE' && ['En Plazo', 'Próximo', 'Sin registro'].includes(r.estado)),
    finalizados: filteredRows.filter((r) => r.item.clasificacionPreservacion === 'REQUIERE' && r.fechaUltimo === today),
    vencidos: filteredRows.filter((r) => r.item.clasificacionPreservacion === 'REQUIERE' && r.estado === 'Atrasado'),
  }), [filteredRows, today]);

  // Materiales ya marcados "No requiere preservación" — se ofrecen aparte
  // en la pestaña Pendientes para poder corregir una clasificación
  // equivocada de No a Sí (Fase 4), sin mezclarlos con el conteo real de
  // "pendientes de clasificar" que ya usan el KPI y el badge de la pestaña.
  const noRequiereRows = useMemo(
    () => filteredRows.filter((r) => r.item.clasificacionPreservacion === 'NO_REQUIERE'),
    [filteredRows]
  );

  const refreshProtocolCounts = useCallback(async () => {
    try {
      const [borradores, finalizados] = await Promise.all([
        protocolosService.listar({ estado: ['BORRADOR', 'EN_PROCESO', 'REABIERTO'] }),
        protocolosService.listar({ estado: ['FINALIZADO', 'APROBADO'] }),
      ]);
      setProtocolCounts({ borradores: borradores?.length || 0, finalizados: finalizados?.length || 0 });
    } catch {
      setProtocolCounts({ borradores: 0, finalizados: 0 });
    }
  }, []);

  useEffect(() => { refreshProtocolCounts(); }, [refreshProtocolCounts]);

  const itemsById = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);

  const handleClasificar = useCallback(async (itemId, estado, observacion) => {
    setClasificacionOverrides((prev) => ({ ...prev, [itemId]: estado }));
    try {
      await clasificacionService.clasificar(itemId, estado, observacion);
      const msg = estado === 'REQUIERE'
        ? 'Material enviado a Protocolos de Preservación'
        : estado === 'CONTROL_INVENTARIO'
        ? 'Material clasificado como Control de inventario'
        : 'Material clasificado como No requiere preservación';
      showToast?.(msg);
      await refreshData?.();
      await refreshProtocolCounts();
    } catch (err) {
      setClasificacionOverrides((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      showToast?.(err.message, 'error');
    }
  }, [refreshData, refreshProtocolCounts, showToast]);

  useEffect(() => {
    if (!Object.keys(clasificacionOverrides).length) return;
    setClasificacionOverrides((prev) => {
      const next = { ...prev };
      for (const s of statuses) {
        if (next[s.item.id] && s.item.clasificacionPreservacion === next[s.item.id]) delete next[s.item.id];
      }
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [statuses, clasificacionOverrides]);

  const handleVerHistorial = useCallback((itemId) => setHistorialItemId(itemId), []);
  const handleVerFicha = useCallback((itemId) => setFichaItemId(itemId), []);
  const handleIniciarProtocolo = useCallback((itemId) => setProtocoloItemId(itemId), []);
  const handleFilterChange = useCallback((key, value) => setGlobalFilters((prev) => ({ ...prev, [key]: value })), []);
  const handleClearFilters = useCallback(() => setGlobalFilters({ query: '', estado: '', protocolo: '', responsable: '', fecha: '', ubicacion: '', proyecto: '' }), []);
  const handleNuevaPreservacion = useCallback(() => setActiveTab('en-proceso'), []);
  const protocoloItem = protocoloItemId ? itemsById.get(protocoloItemId) : null;

  const historialItem = historialItemId ? itemsById.get(historialItemId) : null;
  const ejecucionesDelHistorial = historialItemId ? ejecuciones.filter((e) => e.itemId === historialItemId) : [];

  const fichaStatus = fichaItemId ? statuses.find((s) => s.item.id === fichaItemId) : null;
  const fichaStockInfo = fichaItemId ? computeStock(fichaItemId, movimientos) : null;
  const fichaEjecuciones = fichaItemId ? ejecuciones.filter((e) => e.itemId === fichaItemId) : [];
  const fichaMovimientos = fichaItemId ? movimientos.filter((m) => m.itemId === fichaItemId) : [];

  if (summaryOnly) {
    return (
      <div className="space-y-6 font-sans animate-fade-in w-full">
        <CentroPreservacionResumen
          statuses={filteredRows}
          ejecuciones={ejecuciones}
          catalogos={catalogos}
          onNavigateTab={setActiveTab}
          onIniciarProtocolo={handleIniciarProtocolo}
          onVerHistorial={handleVerHistorial}
        />

        {protocoloItemId && protocoloItem && (
          <ProtocoloDigitalModal
            open={!!protocoloItemId}
            onClose={async () => {
              setProtocoloItemId(null);
              clearPrefill?.();
              await refreshData?.();
              await refreshProtocolCounts();
            }}
            item={protocoloItem}
            user={user}
            today={today}
            showToast={showToast}
          />
        )}

        <PreservacionHistorialModal
          open={!!historialItemId}
          onClose={() => setHistorialItemId(null)}
          item={historialItem}
          ejecuciones={ejecucionesDelHistorial}
          user={user}
          onEvidenceChange={refreshData}
          showToast={showToast}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans animate-fade-in w-full">
      <PreservacionEnterpriseHeader
        onNuevaPreservacion={handleNuevaPreservacion}
        onOpenProtocolos={() => setActiveTab('protocolos')}
        onOpenVencidos={() => setActiveTab('vencidos')}
      />

      <PreservacionFilterBar
        filters={globalFilters}
        options={filterOptions}
        onChange={handleFilterChange}
        onClear={handleClearFilters}
      />

      <div className="flex gap-0.5 overflow-x-auto rounded-lg bg-slate-100 dark:bg-slate-850 border border-slate-200 dark:border-slate-800/80 p-0.5 pb-2 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent dark:scrollbar-thumb-slate-700 shadow-sm w-full [scrollbar-gutter:stable]">
        {WORK_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          const count = tab.key === 'borradores'
            ? protocolCounts.borradores
            : tab.key === 'finalizados'
            ? protocolCounts.finalizados
            : buckets[tab.key]?.length;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`shrink-0 flex items-center gap-2 rounded-md px-4 py-2.5 text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                active 
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
              }`}
            >
              <Icon size={14} className="shrink-0" />
              {tab.label}
              {typeof count === 'number' && (count > 0 || ['borradores', 'finalizados'].includes(tab.key)) && (
                <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[9px] font-mono font-extrabold ${TAB_COUNT_TONES[tab.key] || 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>{count}</span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'materiales' && (
        <div className="tab-transition-panel">
          <CentroPreservacionLista
            mode="materiales"
            rows={buckets.materiales}
            user={user}
            onEditItem={onEditItem}
            onPaintItems={onPaintItems}
            onClasificar={handleClasificar}
            onIniciarProtocolo={handleIniciarProtocolo}
            onVerHistorial={handleVerHistorial}
            onVerFicha={handleVerFicha}
            showToast={showToast}
          />
        </div>
      )}

      {['pendientes-clasificacion', 'en-proceso', 'vencidos'].includes(activeTab) && (
        <div className="tab-transition-panel">
          <CentroPreservacionLista
            mode={activeTab}
            rows={buckets[activeTab]}
            noRequiereRows={activeTab === 'pendientes-clasificacion' ? noRequiereRows : undefined}
            user={user}
            onEditItem={onEditItem}
            onPaintItems={onPaintItems}
            onClasificar={handleClasificar}
            onIniciarProtocolo={handleIniciarProtocolo}
            onVerHistorial={handleVerHistorial}
            onVerFicha={handleVerFicha}
            showToast={showToast}
          />
        </div>
      )}

      {activeTab === 'protocolos' && (
        <div className="tab-transition-panel"><CentroPreservacionProtocolos items={items} user={user} today={today} showToast={showToast} /></div>
      )}

      {activeTab === 'borradores' && (
        <div className="tab-transition-panel"><CentroPreservacionBorradores items={items} onIniciarProtocolo={handleIniciarProtocolo} showToast={showToast} onCountsChange={refreshProtocolCounts} /></div>
      )}

      {activeTab === 'finalizados' && (
        <div className="tab-transition-panel"><CentroPreservacionFinalizados items={items} showToast={showToast} onCountsChange={refreshProtocolCounts} /></div>
      )}

      {activeTab === 'evidencias' && (
        <div className="tab-transition-panel"><CentroPreservacionEvidencias ejecuciones={ejecuciones} items={items} user={user} onVerHistorial={handleVerHistorial} onEvidenceChange={refreshData} showToast={showToast} /></div>
      )}

      {protocoloItemId && protocoloItem && (
        <ProtocoloDigitalModal
          open={!!protocoloItemId}
          onClose={async () => {
              setProtocoloItemId(null);
              clearPrefill?.();
              await refreshData?.();
              await refreshProtocolCounts();
            }}
          item={protocoloItem}
          user={user}
          today={today}
          showToast={showToast}
        />
      )}

      <PreservacionHistorialModal
        open={!!historialItemId}
        onClose={() => setHistorialItemId(null)}
        item={historialItem}
        ejecuciones={ejecucionesDelHistorial}
        user={user}
        onEvidenceChange={refreshData}
        showToast={showToast}
      />

      {fichaItemId && fichaStatus && (
        <ItemDetailModal
          open={!!fichaItemId}
          onClose={() => setFichaItemId(null)}
          item={fichaStatus.item}
          status={fichaStatus}
          stockInfo={fichaStockInfo}
          estadoStock={computeEstadoStock(fichaStockInfo.actual, fichaStockInfo.entradas)}
          execs={fichaEjecuciones}
          movs={fichaMovimientos}
          onAjustarStock={onAjustarStock}
          onEditMovimiento={onEditMovimiento}
          user={user}
          onEvidenceChange={refreshData}
          showToast={showToast}
        />
      )}
    </div>
  );
}
