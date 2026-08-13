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
          <div className="w-full flex-1 flex items-center justify-center">
            {children}
          </div>
        )}
      </div>
    </Panel>
  );
}

