import React, { useState } from 'react';

export function InlineInput({ value, onSave, className = '', ...props }) {
  const [val, setVal] = useState(value || '');
  const [prevValue, setPrevValue] = useState(value);

  if (value !== prevValue) {
    setVal(value || '');
    setPrevValue(value);
  }

  const handleBlur = () => {
    if (val !== value) {
      onSave(val);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const r = Number(e.currentTarget.getAttribute('data-row'));
      const c = Number(e.currentTarget.getAttribute('data-col'));
      const el = document.querySelector(`[data-row="${r + 1}"][data-col="${c}"]`);
      if (el) el.focus();
      else e.currentTarget.blur();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const r = Number(e.currentTarget.getAttribute('data-row'));
      const c = Number(e.currentTarget.getAttribute('data-col'));
      const el = document.querySelector(`[data-row="${r + 1}"][data-col="${c}"]`);
      if (el) el.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const r = Number(e.currentTarget.getAttribute('data-row'));
      const c = Number(e.currentTarget.getAttribute('data-col'));
      const el = document.querySelector(`[data-row="${r - 1}"][data-col="${c}"]`);
      if (el) el.focus();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const r = Number(e.currentTarget.getAttribute('data-row'));
      const c = Number(e.currentTarget.getAttribute('data-col'));
      let nextCol = c + 1;
      let nextRow = r;
      let el = document.querySelector(`[data-row="${nextRow}"][data-col="${nextCol}"]`);
      if (!el) {
        nextCol = 0;
        nextRow = r + 1;
        el = document.querySelector(`[data-row="${nextRow}"][data-col="${nextCol}"]`);
      }
      if (el) el.focus();
    } else if (e.key === 'Escape') {
      e.currentTarget.blur();
    }
  };

  return (
    <input
      type="text"
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={`bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 rounded-lg focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 w-full font-sans text-xs transition-all ${className}`}
      {...props}
    />
  );
}

export function InlineSelect({ value, options = [], onSave, className = '', ...props }) {
  const [val, setVal] = useState(value || '');
  const [prevValue, setPrevValue] = useState(value);

  if (value !== prevValue) {
    setVal(value || '');
    setPrevValue(value);
  }

  const handleChange = (e) => {
    const newVal = e.target.value;
    setVal(newVal);
    onSave(newVal);
  };

  return (
    <select
      value={val}
      onChange={handleChange}
      className={`bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 rounded-lg focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 w-full font-sans text-xs transition-all ${className}`}
      {...props}
    >
      <option value="">—</option>
      {options.map((opt) => (
        <option key={opt} value={opt}>{opt}</option>
      ))}
    </select>
  );
}
