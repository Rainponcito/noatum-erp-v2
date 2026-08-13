import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import Button from './Button';
import DiscardChangesDialog from './DiscardChangesDialog';

// Botón "Atrás" reutilizable para formularios, modales y vistas de
// detalle. Si `isDirty` es true, confirma con el diálogo propio de la app
// antes de salir para no perder cambios sin guardar.
export default function BackButton({ onBack, isDirty = false, label = 'Atrás', className = '', ...props }) {
  const [confirming, setConfirming] = useState(false);

  const handleClick = () => {
    if (isDirty) setConfirming(true);
    else onBack();
  };

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        icon={ArrowLeft}
        onClick={handleClick}
        className={`min-h-[44px] ${className}`}
        aria-label={label}
        {...props}
      >
        {label}
      </Button>
      <DiscardChangesDialog
        open={confirming}
        onConfirm={() => { setConfirming(false); onBack(); }}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
