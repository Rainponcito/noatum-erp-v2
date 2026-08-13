import React from 'react';
import { inputCls, inputErrCls } from './TextInput';

export default function TextArea({ error, className = '', ...props }) {
  return <textarea className={`${error ? inputErrCls : inputCls} ${className}`} rows={2} {...props} />;
}
