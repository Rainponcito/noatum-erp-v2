'use client';
import React, { createContext, useContext, useState, useCallback } from 'react';

// Reemplaza al botón flotante (FAB) que vivía sobre el contenido de la
// lista: en vez de un círculo fijo que tarde o temprano termina tapando
// alguna tarjeta corta, las acciones rápidas de cada vista (ej.
// "Registrar recepción", "Recepción múltiple", "Asistente IA") se
// registran acá, y BottomNavBar las muestra como un menú tipo speed-dial
// al mantener presionado el ícono de esa misma sección — mismo gesto que
// los accesos directos del Home de iPhone, con el look de abanico de
// acciones que usa el "+" de Google Drive.
const QuickActionContext = createContext(null);

export function QuickActionProvider({ children }) {
  // { key, actions: [{ label, icon, tone, onClick }] } — key es el mismo
  // key de NAV_ITEMS (ej. 'recepciones') para que BottomNavBar sepa en
  // qué ícono mostrarlo. null cuando la vista actual no tiene ninguna.
  const [quickAction, setQuickAction] = useState(null);

  // Las secciones que viven en la hoja "Más" (ej. Centro de Preservación,
  // Guías a chequear cuando el rol no las tiene en la fila principal)
  // nunca están montadas mientras se navega por otra sección — por lo
  // tanto su quickAction de arriba jamás coincide y su "+" en esa hoja
  // quedaría siempre inerte. pendingKey resuelve eso: tocar el "+" pide
  // esa acción (guarda su key acá) y navega; una vez la vista de destino
  // monta, se ve a sí misma en pendingKey, dispara su acción y limpia.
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
