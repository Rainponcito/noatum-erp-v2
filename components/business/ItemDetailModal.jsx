import React, { useState, useMemo, useEffect } from 'react';
import { displayNoatumCode } from '@/lib/helpers';
import { MapPin, Info, Camera, History, Truck, Pencil, Calendar, ShieldCheck, ShieldOff, SlidersHorizontal } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import EvidenceManager from '@/components/business/EvidenceManager';
import ProtocolBadge from '@/components/ui/ProtocolBadge';
import AjusteStockModal from './AjusteStockModal';
import EditarCantidadModal from './EditarCantidadModal';
import { formatDisplay, formatDias } from '@/lib/helpers';
import { STOCK_STYLES } from '@/lib/constants';
import { clasificacionService } from '@/lib/services/clasificacionService';
import { hasAdminAccess, canAccessModule } from '@/lib/permissions';

function ActividadesTags({ codes = [] }) {
  if (!codes || !codes.length) return <span className="text-slate-400 dark:text-slate-500">—</span>;
  return (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {codes.map((c) => (
        <ProtocolBadge key={c} codigo={c} showName={false} className="h-5 w-5 text-[9px]" />
      ))}
    </span>
  );
}

export default function ItemDetailModal({ open, onClose, item, status, stockInfo, estadoStock, execs = [], movs = [], onEdit, onAjustarStock, onEditMovimiento, user, onEvidenceChange, showToast }) {
  const [activeTab, setActiveTab] = useState('info');
  const [clasifHistorial, setClasifHistorial] = useState([]);
  const [ajusteOpen, setAjusteOpen] = useState(false);
  const [editCantidadTipo, setEditCantidadTipo] = useState(null); // 'Entrada' | 'Salida' | null
  const puedeEditarMovimientos = !!onEditMovimiento && canAccessModule(user?.role, 'movimientos');

  // El historial de clasificación (Sí/No requiere preservación) se carga
  // solo al abrir el modal para este material puntual — no se precarga
  // para toda la lista, igual criterio de performance que las evidencias.
  useEffect(() => {
    if (!open || !item?.id) {
      setClasifHistorial([]);
      return;
    }
    let cancelled = false;
    clasificacionService.historial(item.id)
      .then((data) => { if (!cancelled) setClasifHistorial(data || []); })
      .catch(() => { if (!cancelled) setClasifHistorial([]); });
    return () => { cancelled = true; };
  }, [open, item?.id]);

  const timeline = useMemo(() => {
    if (!open || !item) return [];
    const list = [];

    // Add movements
    for (const m of movs) {
      list.push({
        timestamp: m.fechaHora || `${m.fecha} 00:00:00`,
        date: m.fecha,
        type: m.tipo === 'Entrada' ? 'RECEPCIÓN' : 'DESPACHO',
        cantidad: m.cantidad,
        detailsResto: m.tipo === 'Entrada'
          ? ` · PROVEEDOR: ${m.usuario || '—'} · GUÍA: ${m.guia || '—'}`
          : ` · FMR: ${m.fmr || '—'} · PICKING: ${m.pickingTicket || '—'} · CUSTODIA: ${m.usuario || '—'}`,
        user: m.usuario || 'SISTEMA'
      });
    }

    // Add executions
    for (const e of execs) {
      list.push({
        timestamp: `${e.fecha} 12:00:00`,
        date: e.fecha,
        type: 'PRESERVACIÓN',
        details: `PROTOCOLOS: ${(e.actividades || []).join(', ')} · TURNO: ${e.turno || '—'} · NOTA: ${e.observaciones || '—'} · EVIDENCIAS: ${e.fotoCount || 0}`,
        user: e.usuario || 'OPERADOR'
      });
    }

    // Add classification decisions (Sí/No requiere preservación)
    for (const c of clasifHistorial) {
      list.push({
        timestamp: c.hora ? `${c.fecha} ${c.hora}` : `${c.fecha} 00:00:00`,
        date: c.fecha,
        type: 'CLASIFICACIÓN',
        details: `ESTADO: ${c.estado_nuevo === 'REQUIERE' ? 'Sí requiere preservación' : c.estado_nuevo === 'CONTROL_INVENTARIO' ? 'Control de inventario' : 'No requiere preservación'}${c.observacion ? ` · NOTA: ${c.observacion}` : ''}`,
        user: c.usuario || 'SISTEMA',
        requiere: c.estado_nuevo === 'REQUIERE',
      });
    }

    // Sort in reverse chronological order (newest first)
    return list.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [open, item, movs, execs, clasifHistorial]);

  if (!open || !item) return null;

  return (
    <>
    <Modal open={open} onClose={onClose} wide title={item.descripcion} subtitle={`Código Noatum: ${displayNoatumCode(item)}`}>
      <div className="space-y-4 font-sans">
        {/* Status badges row */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800/60 pb-3">
          <Badge status={status.estado} />
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${STOCK_STYLES[estadoStock].bg} ${STOCK_STYLES[estadoStock].text} ${STOCK_STYLES[estadoStock].border}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${STOCK_STYLES[estadoStock].dot}`} /> {estadoStock}
          </span>
          <span className="text-xs text-slate-400">·</span>
          <span className="text-xs font-semibold text-slate-550 dark:text-slate-400">{item.proveedor || 'Sin Proveedor'}</span>
          {item.unidadTotal > 1 && (
            <span className="inline-flex items-center rounded-full border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-900/20 px-2.5 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-400">
              Unidad {item.unidadNum} de {item.unidadTotal}
            </span>
          )}
          {item.recepcionCodigo && (
            <span className="text-xs font-mono font-semibold text-slate-450" title="Código de recepción">
              {item.recepcionCodigo}
            </span>
          )}
          {onEdit && (
            <Button size="sm" variant="secondary" icon={Pencil} className="ml-auto border-slate-300 dark:border-slate-800" onClick={onEdit}>Editar</Button>
          )}
        </div>

        {/* Tab switcher */}
        <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-855 border border-slate-200 dark:border-slate-800/80 p-0.5 shrink-0 shadow-sm w-full sm:w-auto">
          <button 
            type="button" 
            onClick={() => setActiveTab('info')} 
            className={`px-4 py-2.5 text-xs font-bold transition-all rounded-md cursor-pointer ${
              activeTab === 'info' 
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40' 
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
            }`}
          >
            Información General
          </button>
          <button 
            type="button" 
            onClick={() => setActiveTab('log')} 
            className={`px-4 py-2.5 text-xs font-bold transition-all rounded-md cursor-pointer ${
              activeTab === 'log' 
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40' 
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
            }`}
          >
            Historial / Log
          </button>
        </div>

        {activeTab === 'info' && (
          <div className="tab-transition-panel space-y-5">
            {/* Info Grid */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 p-3 border border-slate-150 dark:border-slate-800/80">
                <div className="mb-1 flex items-center justify-between gap-1">
                  <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500">Stock actual</p>
                  {onAjustarStock && hasAdminAccess(user?.role) && (
                    <button
                      type="button"
                      onClick={() => setAjusteOpen(true)}
                      title="Ajustar stock"
                      className="rounded-lg p-1 text-slate-400 hover:bg-blue-500/10 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal size={12} />
                    </button>
                  )}
                </div>
                <p className="font-mono text-base font-bold text-slate-800 dark:text-slate-200">
                  {stockInfo.actual} <span className="text-xs font-semibold text-slate-450 dark:text-slate-500 font-sans">{item.unidad}</span>
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 p-3 border border-slate-150 dark:border-slate-800/80">
                <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500 mb-1">Movimientos</p>
                <p className="flex items-center gap-2.5 text-sm font-bold text-slate-800 dark:text-slate-200">
                  <span className="inline-flex items-center gap-0.5">
                    <span className="text-emerald-600 dark:text-emerald-500">+{stockInfo.entradas}</span>
                    {puedeEditarMovimientos && (
                      <button
                        type="button"
                        onClick={() => setEditCantidadTipo('Entrada')}
                        title="Editar cantidad recibida"
                        className="rounded-lg p-1 text-slate-350 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                      >
                        <Pencil size={11} />
                      </button>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <span className="text-rose-600 dark:text-rose-500">−{stockInfo.salidas}</span>
                    {puedeEditarMovimientos && (
                      <button
                        type="button"
                        onClick={() => setEditCantidadTipo('Salida')}
                        title="Editar cantidad despachada"
                        className="rounded-lg p-1 text-slate-350 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Pencil size={11} />
                      </button>
                    )}
                  </span>
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 p-3 border border-slate-150 dark:border-slate-800/80">
                <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500 mb-1">Ubicación</p>
                <p className="flex items-center gap-1 text-sm font-bold text-slate-800 dark:text-slate-200">
                  <MapPin size={13} className="text-slate-400" />
                  <span className="truncate">{item.ubicacion || '—'}</span>
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 p-3 border border-slate-150 dark:border-slate-800/80">
                <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500 mb-1">Custodia</p>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate">{item.custodia || '—'}</p>
              </div>
            </div>

            {/* Custom classification codes */}
            <div className="grid grid-cols-2 gap-4 border-t border-slate-100 dark:border-slate-800/60 pt-4">
              <div>
                <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-550 mb-0.5">Item Code</p>
                <p className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">{item.itemCode || '—'}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-550 mb-0.5">TAG</p>
                <p className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">{item.tag || '—'}</p>
              </div>
            </div>

            {/* ID Interno (UUID) for Admin only */}
            {hasAdminAccess(user?.role) && (
              <div className="border-t border-slate-100 dark:border-slate-800/60 pt-4">
                <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-550 mb-0.5">ID interno (UUID)</p>
                <p className="text-xs font-mono text-slate-500 select-all">{item.id}</p>
              </div>
            )}

            {/* Preservation Protocol details */}
            {item.tipoResguardo && (
              <div className="rounded-xl bg-blue-500/5 border border-blue-500/10 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-450">Protocolo de Preservación</h4>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 text-xs">
                  <div>
                    <p className="text-slate-405 dark:text-slate-500 font-medium">Tipo resguardo</p>
                    <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">{item.tipoResguardo}</p>
                  </div>
                  <div>
                    <p className="text-slate-405 dark:text-slate-500 font-medium">Frecuencia</p>
                    <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">{item.frecuencia}</p>
                  </div>
                  <div>
                    <p className="text-slate-405 dark:text-slate-500 font-medium">Último check</p>
                    <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 font-mono">{formatDisplay(status.fechaUltimo)}</p>
                  </div>
                  <div>
                    <p className="text-slate-405 dark:text-slate-500 font-medium">Próximo check</p>
                    <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 font-mono">{formatDisplay(status.fechaProxima)}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Observaciones */}
            {item.observaciones && (
              <div className="flex gap-2.5 rounded-xl border border-amber-250 dark:border-amber-900/30 bg-amber-50 dark:bg-amber-955/10 p-3.5 text-xs text-amber-850 dark:text-amber-400">
                <Info size={14} className="mt-0.5 shrink-0 text-amber-500" />
                <p className="leading-relaxed">{item.observaciones}</p>
              </div>
            )}

            {/* Photos section */}
            <div className="border-t border-slate-100 dark:border-slate-800/60 pt-4">
              <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-550 dark:text-slate-400 select-none">
                <Camera size={13} /> Evidencia de recepción
              </h4>
              <EvidenceManager tipo="item" recordId={item.id} user={user} onUpdate={onEvidenceChange} showToast={showToast} />
            </div>
          </div>
        )}

        {activeTab === 'log' && (
          <div className="tab-transition-panel py-1">
            <h4 className="mb-4 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-550 dark:text-slate-400 select-none">
              <Calendar size={13} /> Bitácora Histórica (Actividades)
            </h4>
            <div className="max-h-[380px] overflow-y-auto pr-1">
              <ul className="space-y-4 relative before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-[1px] before:bg-slate-200 dark:before:bg-slate-850">
                {timeline.map((event, idx) => (
                  <li key={idx} className="relative pl-7 pb-1">
                    <div className={`absolute left-[7px] top-1.5 h-2.5 w-2.5 rounded-full border border-white dark:border-slate-900 ring-4 ${
                      event.type === 'RECEPCIÓN'
                        ? 'bg-emerald-500 ring-emerald-500/10'
                        : event.type === 'DESPACHO'
                        ? 'bg-rose-500 ring-rose-500/10'
                        : event.type === 'CLASIFICACIÓN'
                        ? (event.requiere ? 'bg-sky-500 ring-sky-500/10' : 'bg-slate-450 ring-slate-450/10')
                        : 'bg-blue-500 ring-blue-500/10'
                    }`} />
                    <div className="flex items-center justify-between mb-1.5">
                      <span className={`inline-flex items-center gap-1 font-mono text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded border ${
                        event.type === 'RECEPCIÓN'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-405 border-emerald-500/20'
                          : event.type === 'DESPACHO'
                          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-455 border-rose-500/20'
                          : event.type === 'CLASIFICACIÓN'
                          ? (event.requiere ? 'bg-sky-500/10 text-sky-700 dark:text-sky-450 border-sky-500/20' : 'bg-slate-450/10 text-slate-600 dark:text-slate-400 border-slate-450/20')
                          : 'bg-blue-500/10 text-blue-700 dark:text-blue-450 border-blue-500/20'
                      }`}>
                        {event.type === 'CLASIFICACIÓN' && (event.requiere ? <ShieldCheck size={10} /> : <ShieldOff size={10} />)}
                        {event.type}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                        {formatDisplay(event.date)} · {event.timestamp.slice(11, 16)}
                      </span>
                    </div>
                    {event.type === 'RECEPCIÓN' || event.type === 'DESPACHO' ? (
                      <p className="text-xs text-slate-800 dark:text-slate-200 font-semibold leading-relaxed">
                        CANTIDAD:{' '}
                        <span className={event.type === 'RECEPCIÓN' ? 'text-green-600 dark:text-green-400 font-extrabold font-mono' : 'text-red-600 dark:text-red-400 font-extrabold font-mono'}>
                          {event.type === 'RECEPCIÓN' ? '' : '−'}{event.cantidad}
                        </span>
                        {event.detailsResto}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-800 dark:text-slate-200 font-semibold leading-relaxed">{event.details}</p>
                    )}
                    <p className="text-[9px] text-slate-400 dark:text-slate-500 mt-1 uppercase font-mono">EJECUTADO POR: {event.user}</p>
                  </li>
                ))}
                {timeline.length === 0 && (
                  <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-8 select-none">Sin movimientos registrados aún.</p>
                )}
              </ul>
            </div>
          </div>
        )}
      </div>
    </Modal>
    {onAjustarStock && (
      <AjusteStockModal
        open={ajusteOpen}
        onClose={() => setAjusteOpen(false)}
        item={item}
        stockActual={stockInfo.actual}
        onConfirm={(nuevoStock, motivo) => onAjustarStock(item.id, nuevoStock, motivo)}
      />
    )}
    {puedeEditarMovimientos && (
      <EditarCantidadModal
        open={!!editCantidadTipo}
        onClose={() => setEditCantidadTipo(null)}
        item={item}
        tipo={editCantidadTipo}
        movimientos={movs.filter((m) => m.tipo === editCantidadTipo)}
        onEditMovimiento={onEditMovimiento}
        showToast={showToast}
      />
    )}
    </>
  );
}
