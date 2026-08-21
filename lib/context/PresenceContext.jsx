'use client';
import React, { createContext, useContext } from 'react';
import { usePresence } from '@/lib/hooks/usePresence';

// Mismo patrón que OfflineContext.jsx: se monta una vez en app/page.js y
// se expone por contexto, para que Header (lista de conectados) y
// MapaBodegaView compartan el mismo canal de Presence en vez de abrir
// uno cada uno.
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
