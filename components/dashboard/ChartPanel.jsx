import React from 'react';
import { BarChart3 } from 'lucide-react';
import Panel from '@/components/ui/Panel';
import EmptyState from '@/components/ui/EmptyState';

export default function ChartPanel({ title, subtitle, actions, isEmpty, emptyLabel, height = 260, children, className }) {
  return (
    <Panel 
      title={title} 
      subtitle={subtitle} 
      actions={actions} 
      className={`shadow-none rounded-xl border border-slate-200 dark:border-slate-800/80 ${className || ''}`}
    >
      <div style={{ minHeight: `${height}px` }} className="w-full flex flex-col justify-center">
        {isEmpty ? (
          <div className="flex flex-col items-center justify-center py-8" style={{ minHeight: `${height}px` }}>
            <EmptyState icon={BarChart3} title={emptyLabel || 'Sin datos para los filtros actuales'} />
          </div>
        ) : (
          // Sin `flex items-center justify-center` acá a propósito: un
          // ResponsiveContainer de Recharts adentro de un padre flex sin
          // `min-w-0` puede medir un ancho casi nulo en el primer render
          // (el flex item por defecto tiene min-width:auto, así que el
          // contenido -el SVG del chart- termina dictando el tamaño en
          // vez de heredar el ancho real del panel) — un bug intermitente
          // que se vio recién con paneles nuevos: el chart cargaba con
          // datos reales pero sin ninguna barra dibujada, ancho ~8px.
          <div className="w-full flex-1 min-w-0">
            {children}
          </div>
        )}
      </div>
    </Panel>
  );
}

