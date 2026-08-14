'use client';
import React, { createContext, useContext, useState } from 'react';

// Contexto mínimo para que el asistente flotante de IA (montado una sola
// vez, arriba de todo, en app/page.js) sepa en qué pantalla está el
// usuario y si hay un Protocolo Digital abierto — sin tener que pasar
// esos datos por props a través de todo el árbol (AppContent →
// CentroPreservacionView → ProtocoloDigitalModal). El propio modal se
// registra/desregistra acá al abrirse/cerrarse (ver
// ProtocoloDigitalModal.jsx), y el widget solo lee.
const AIAssistantContext = createContext(null);

export function AIAssistantProvider({ view, children }) {
  const [activeProtocolo, setActiveProtocolo] = useState(null);
  // Abierto/cerrado también vive acá (no como estado local de
  // AIAssistantWidget) para que BottomNavBar pueda abrir el panel desde
  // su propio botón, anclado dentro de la barra de navegación — nunca
  // más un círculo flotando libre sobre el contenido de la lista, que es
  // lo que causaba la superposición.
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

// Nombres de pantalla amigables para el contexto que se le pasa a la IA
// en la consulta general — mismas etiquetas que ya usa el Sidebar
// (components/Sidebar.jsx NAV_ITEMS), para no inventar una segunda
// nomenclatura de las mismas vistas.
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
  admin: 'Administración',
  perfil: 'Perfil',
};
