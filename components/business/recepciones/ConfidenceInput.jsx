import React from 'react';
import Field from '@/components/ui/Field';
import TextInput from '@/components/ui/TextInput';

export function confidenceLevel(confidence) {
  const value = Number(confidence || 0);
  if (value >= 0.85) return { label: 'Alta', className: 'text-emerald-600 dark:text-emerald-400' };
  if (value >= 0.6) return { label: 'Media', className: 'text-amber-600 dark:text-amber-400' };
  return { label: 'Baja', className: 'text-rose-600 dark:text-rose-400' };
}

export default function ConfidenceInput({ label, value, confidence, onChange, type = 'text', placeholder, className = '' }) {
  const level = confidenceLevel(confidence);
  const hint = confidence === undefined ? undefined : <span className={level.className}>Confianza {level.label}</span>;
  return (
    <Field label={label} hint={hint}>
      <TextInput type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={className} />
    </Field>
  );
}
