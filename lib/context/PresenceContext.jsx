'use client';
import React, { createContext, useContext } from 'react';
import { usePresence } from '@/lib/hooks/usePresence';

// Mismo patrón que OfflineContext.jsx: el hook se monta UNA sola vez acá
// (en app/page.js) y se expone por contexto, para que Header.jsx (lista
// de "conectados") y MapaBodegaView.jsx (marcar/leer ubicación en vivo)
// compartan el mismo canal de Presence en vez de abrir uno cada uno —
// dos conexiones del mismo usuario al mismo canal solo desperdician
// recursos y complican el estado sin ninguna ganancia real.
const PresenceContext = createContext(null);

export function PresenceProvider({ enabled, user, children }) {
  const { online, updatePresence } = usePresence({ enabled, user });
  return (
    <PresenceContext.Provider value={{ online, updatePresence }}>
      {children}
    </PresenceContext.Provider>
  );
}

export function usePresenceContext() {
  return useContext(PresenceContext) || { online: [], updatePresence: () => {} };
}
