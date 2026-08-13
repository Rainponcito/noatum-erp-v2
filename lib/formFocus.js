// Lleva el foco al primer campo inválido tras una validación fallida.
// Depende de que el Field del campo tenga `name` igual a la clave de
// error correspondiente (data-field="<name>" en el DOM).
export function focusFirstError(errors) {
  const firstKey = Object.keys(errors)[0];
  if (!firstKey || typeof document === 'undefined') return;
  requestAnimationFrame(() => {
    const el = document.querySelector(`[data-field="${firstKey}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const focusable = el.querySelector('input, select, textarea, button');
    focusable?.focus();
  });
}
