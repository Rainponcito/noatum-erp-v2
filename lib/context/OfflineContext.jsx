'use client';
import React, { createContext, useContext } from 'react';

// Contexto mínimo para que cualquier componente del árbol pueda encolar
// una acción offline (hoy: subir una foto de evidencia) sin tener que
// recibir `online`/`handleOfflineSave` por props a través de varios
// niveles (ItemsView → ItemDetailModal → EvidenceManager, o
// PreservacionView/CentroPreservacionView → PreservacionHistorialModal →
// EvidenceManager). El propio `useOfflineSync` (montado una sola vez en
// app/page.js) sigue siendo la única fuente de verdad de la cola —
// mismo patrón que AIAssistantContext.
const OfflineContext = createContext(null);

export function OfflineProvider({ online, syncQueue, handleOfflineSave, cancelQueuedTask, children }) {
  return (
    <OfflineContext.Provider value={{ online, syncQueue, handleOfflineSave, cancelQueuedTask }}>
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  return useContext(OfflineContext) || { online: true, syncQueue: [], handleOfflineSave: () => {}, cancelQueuedTask: () => {} };
}
