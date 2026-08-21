'use client';
import React, { createContext, useContext, useState } from 'react';

// Le dice al asistente flotante en qué pantalla está el usuario y si hay
// un Protocolo Digital abierto, sin pasar esos datos por props por todo
// el árbol. El modal se registra/desregistra acá solo (ProtocoloDigitalModal.jsx).
const AIAssistantContext = createContext(null);

export function AIAssistantProvider({ view, children }) {
  const [activeProtocolo, setActiveProtocolo] = useState(null);
  // Vive acá y no como estado local del widget para que BottomNavBar
  // también pueda abrir el panel desde su propio botón.
  const [open, setOpen] = useState(false);
  return (
    <AIAssistantContext.Provider value={{ view, activeProtocolo, setActiveProtocolo, open, setOpen }}>
      {children}
    </AIAssistantContext.Provider>
  );
}

export function useAIAssistantContext() {
  return useContext(AIAssistantContext) || { view: null, activeProtocolo: null, setActiveProtocolo: () => {}, open: false, setOpen: () => {} };
}

// Mismas etiquetas que usa el Sidebar (NAV_ITEMS), para no tener dos
// nomenclaturas distintas de las mismas vistas.
export const VIEW_LABELS = {
  dashboard: 'Dashboard',
  items: 'Materiales',
  recepciones: 'Recepciones',
  despachos: 'Despachos',
  stock: 'Stock',
  'guias-despacho': 'Guías a chequear',
  'carga-descarga': 'Carga/Descarga Camión',
  ejecuciones: 'Centro de Preservación',
  movimientos: 'Historial',
  ranking: 'Avance por Turno',
  'historial-actividad': 'Historial de Actividad',
  auditoria: 'Auditoría',
  admin: 'Soporte',
  perfil: 'Perfil',
};
