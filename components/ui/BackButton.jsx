import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import Button from './Button';
import DiscardChangesDialog from './DiscardChangesDialog';

// si isDirty, confirma antes de salir con el diálogo de descartar cambios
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
