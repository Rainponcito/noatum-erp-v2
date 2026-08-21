'use client';
import React, { createContext, useContext } from 'react';

// Evita pasar `online`/`handleOfflineSave` por props a través de varios
// niveles (ItemsView -> ItemDetailModal -> EvidenceManager, etc).
// useOfflineSync (montado una vez en app/page.js) sigue siendo la fuente
// de verdad de la cola — mismo patrón que AIAssistantContext.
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
