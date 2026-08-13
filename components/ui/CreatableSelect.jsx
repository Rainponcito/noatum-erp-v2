import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import TextInput, { inputCls, inputErrCls } from './TextInput';
import Button from './Button';

export default function CreatableSelect({ value, onChange, options = [], placeholder, error, onAddOption }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  // Append current value if not present in the options list to avoid controlled select reset issues
  const finalOptions = [...options];
  if (value && !finalOptions.includes(value) && value !== '__add__') {
    finalOptions.push(value);
  }

  if (adding) {
    return (
      <div className="flex gap-2 w-full" onClick={(e) => e.stopPropagation()}>
        <TextInput
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              const v = draft.trim().toUpperCase();
              if (v) {
                onChange(v);
                if (onAddOption) onAddOption(v);
              }
              setAdding(false);
              setDraft('');
            }
          }}
          placeholder="NUEVA OPCIÓN..."
          className="flex-1"
        />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-[38px] px-3 border-slate-300 dark:border-slate-700 rounded-md"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const v = draft.trim().toUpperCase();
            if (v) {
              onChange(v);
              if (onAddOption) onAddOption(v);
            }
            setAdding(false);
            setDraft('');
          }}
        >
          <Check size={16} strokeWidth={3} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-[38px] px-3 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-md"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setAdding(false);
            setDraft('');
          }}
        >
          <X size={16} strokeWidth={3} />
        </Button>
      </div>
    );
  }

  return (
    <select
      className={`${error ? inputErrCls : inputCls}`}
      value={value || ''}
      onChange={(e) => (e.target.value === '__add__' ? setAdding(true) : onChange(e.target.value))}
    >
      <option value="">{placeholder}</option>
      {finalOptions.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
      <option value="__add__" className="text-blue-600 font-bold dark:text-blue-400 bg-blue-50 dark:bg-slate-900">
        + AGREGAR NUEVA OPCIÓN…
      </option>
    </select>
  );
}