import React from 'react';
import { 
  AlertTriangle, 
  Clock, 
  PackageX, 
  ImageOff, 
  RefreshCw, 
  WifiOff, 
  ChevronRight, 
  ShieldCheck 
} from 'lucide-react';
import Panel from '@/components/ui/Panel';
import EmptyState from '@/components/ui/EmptyState';

const SEVERITY_CARDS = {
  critical: 'bg-red-500/5 hover:bg-red-500/10 border-red-500/15 hover:border-red-500/30 text-red-500 shadow-[0_2px_12px_rgba(239,68,68,0.03)]',
  warning: 'bg-amber-500/5 hover:bg-amber-500/10 border-amber-500/15 hover:border-amber-500/30 text-amber-500 shadow-[0_2px_12px_rgba(245,158,11,0.03)]',
  info: 'bg-blue-500/5 hover:bg-blue-500/10 border-blue-500/15 hover:border-blue-500/30 text-blue-400 shadow-[0_2px_12px_rgba(59,130,246,0.03)]',
};

const SEVERITY_ICONS = {
  critical: 'bg-red-500/10 text-red-500 border border-red-500/20 shadow-[0_2px_10px_rgba(239,68,68,0.12)]',
  warning: 'bg-amber-500/10 text-amber-500 border border-amber-500/20 shadow-[0_2px_10px_rgba(245,158,11,0.12)]',
  info: 'bg-blue-500/10 text-blue-500 border border-blue-500/20 shadow-[0_2px_10px_rgba(59,130,246,0.12)]',
};

const ICONS_BY_ID = {
  vencidas: AlertTriangle,
  proximas: Clock,
  stock: PackageX,
  evidencia: ImageOff,
  sync: RefreshCw,
  offline: WifiOff,
};

export default function AlertPanel({ alerts = [], onSelect }) {
  return (
    <Panel 
      title="Alertas y notificaciones" 
      subtitle="Situaciones activas que requieren atención"
      className="shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80"
    >
      {alerts.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="Todo en orden" subtitle="No hay alertas activas para los filtros seleccionados." />
      ) : (
        <div className="space-y-2.5">
          {alerts.map((alert) => {
            const cardStyle = SEVERITY_CARDS[alert.severity] || SEVERITY_CARDS.info;
            const iconStyle = SEVERITY_ICONS[alert.severity] || SEVERITY_ICONS.info;
            const Icon = ICONS_BY_ID[alert.id] || AlertTriangle;
            const clickable = typeof onSelect === 'function';
            
            return (
              <div key={alert.id} className="w-full">
                <button
                  type="button"
                  onClick={clickable ? () => onSelect(alert) : undefined}
                  disabled={!clickable}
                  aria-label={`${alert.label}${alert.count ? `, ${alert.count} elementos` : ''}`}
                  className={`flex w-full items-center gap-3.5 p-3.5 text-left rounded-xl border transition-all duration-200 ${cardStyle} ${clickable ? 'cursor-pointer hover:shadow-md active:scale-[0.98] active:duration-75' : 'cursor-default'}`}
                >
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconStyle}`}>
                    <Icon size={18} strokeWidth={2} />
                  </div>
                  
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold leading-tight">
                      {alert.label}
                    </span>
                    {alert.count !== null && alert.count !== undefined && (
                      <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-1">
                        {alert.count} elemento(s) detectado(s) · Requiere acción
                      </span>
                    )}
                  </span>
                  
                  {clickable && (
                    <ChevronRight size={14} className="shrink-0 text-slate-400 dark:text-slate-500" strokeWidth={2.5} />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
