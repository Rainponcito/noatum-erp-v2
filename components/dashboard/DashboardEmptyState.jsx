import React from 'react';
import { FilterX, ServerCrash } from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import Button from '@/components/ui/Button';

export default function DashboardEmptyState({ variant = 'empty', onAction }) {
  if (variant === 'error') {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-8">
        <EmptyState
          icon={ServerCrash}
          title="No se pudo cargar la información del dashboard"
          subtitle="Hubo un problema de conexión con el servidor. Puedes reintentar la carga."
        />
        {onAction && (
          <Button 
            variant="secondary" 
            onClick={onAction} 
            className="font-bold rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Reintentar
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-8">
      <EmptyState
        icon={FilterX}
        title="No hay datos para los filtros seleccionados"
        subtitle="Prueba a ampliar el rango de fechas o quitar alguno de los filtros activos."
      />
      {onAction && (
        <Button 
          variant="secondary" 
          onClick={onAction} 
          className="font-bold rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Limpiar filtros
        </Button>
      )}
    </div>
  );
}

