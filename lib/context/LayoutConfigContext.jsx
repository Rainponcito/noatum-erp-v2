'use client';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { layoutConfigService } from '@/lib/services/layoutConfigService';
import { ROLES } from '@/lib/permissions';

const LayoutConfigContext = createContext(null);

const SAVE_DEBOUNCE_MS = 700;

// Orden del menú y de Accesos Rápidos, compartido por todo el equipo.
// Se pide una vez acá (mismo patrón que PresenceContext.jsx) y
// Sidebar/bottom-nav/Dashboard lo consumen de acá. Solo Soporte reordena
// (canEdit); el resto solo lee.
export function LayoutConfigProvider({ user, children }) {
  const [navOrder, setNavOrderState] = useState([]);
  const [quickAccessOrder, setQuickAccessOrderState] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const saveTimerRef = useRef(null);
  const canEdit = user?.role === ROLES.SOPORTE;

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    layoutConfigService.get()
      .then((res) => {
        if (cancelled) return;
        setNavOrderState(res.navOrder || []);
        setQuickAccessOrderState(res.quickAccessOrder || []);
        setLoaded(true);
      })
      .catch(() => setLoaded(true)); // sin orden guardado -> se usa el orden por defecto de cada lista
    return () => { cancelled = true; };
  }, [user?.username]);

  // Debounce antes de guardar — onReorder de framer-motion dispara seguido mientras se arrastra.
  const persist = useCallback((payload) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      layoutConfigService.save(payload).catch(() => {}); // el estado local ya se actualizó; un fallo acá se reintenta solo en el próximo reorder
    }, SAVE_DEBOUNCE_MS);
  }, []);

  const setNavOrder = useCallback((keys) => {
    setNavOrderState(keys);
    persist({ navOrder: keys });
  }, [persist]);

  const setQuickAccessOrder = useCallback((keys) => {
    setQuickAccessOrderState(keys);
    persist({ quickAccessOrder: keys });
  }, [persist]);

  return (
    <LayoutConfigContext.Provider value={{ navOrder, quickAccessOrder, loaded, canEdit, setNavOrder, setQuickAccessOrder }}>
      {children}
    </LayoutConfigContext.Provider>
  );
}

export function useLayoutConfigContext() {
  return useContext(LayoutConfigContext) || {
    navOrder: [], quickAccessOrder: [], loaded: false, canEdit: false,
    setNavOrder: () => {}, setQuickAccessOrder: () => {},
  };
}
