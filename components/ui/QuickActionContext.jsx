'use client';
import React, { createContext, useContext, useState, useCallback } from 'react';

// Registro de acciones rápidas por vista. BottomNavBar las muestra como
// speed-dial al mantener presionado el ícono de la sección.
const QuickActionContext = createContext(null);

export function QuickActionProvider({ children }) {
  // { key, actions: [...] } — key coincide con NAV_ITEMS. null si la vista actual no tiene acciones.
  const [quickAction, setQuickAction] = useState(null);

  // pendingKey es para secciones de la hoja "Más": no están montadas
  // mientras se navega por otra, así que su quickAction nunca coincide.
  // El "+" guarda la key acá y navega; la vista de destino se ve a sí
  // misma en pendingKey, dispara la acción y limpia.
  const [pendingKey, setPendingKey] = useState(null);
  const requestQuickAction = useCallback((key) => setPendingKey(key), []);
  const clearPendingQuickAction = useCallback(() => setPendingKey(null), []);

  return (
    <QuickActionContext.Provider value={{ quickAction, setQuickAction, pendingKey, requestQuickAction, clearPendingQuickAction }}>
      {children}
    </QuickActionContext.Provider>
  );
}

export function useQuickActionContext() {
  return useContext(QuickActionContext) || {
    quickAction: null,
    setQuickAction: () => {},
    pendingKey: null,
    requestQuickAction: () => {},
    clearPendingQuickAction: () => {},
  };
}
