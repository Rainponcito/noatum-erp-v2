import React from 'react';
import { inputCls, inputErrCls } from './TextInput';

export default function Select({ error, options, placeholder = 'Seleccionar…', className = '', ...props }) {
  return (
    <select className={`${error ? inputErrCls : inputCls} ${className}`} {...props}>
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}