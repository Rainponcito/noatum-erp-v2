"use client";

import { useState, useCallback, useEffect, useMemo } from 'react';

const STORAGE_KEY = 'noatum_dashboard_filters';

const DEFAULT_FILTERS = {
  period: 'month', // 'day' | 'week' | 'month' | 'custom'
  dateFrom: null,
  dateTo: null,
  proveedor: '',
  ubicacion: '',
  tipoMovimiento: '',
  estadoPreservacion: '',
};

function loadInitial() {
  if (typeof window === 'undefined') return DEFAULT_FILTERS;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_FILTERS;
    return { ...DEFAULT_FILTERS, ...JSON.parse(raw) };
  } catch (err) {
    return DEFAULT_FILTERS;
  }
}

// Estado de filtros del Dashboard ejecutivo. Se persiste en sessionStorage
// (no localStorage) para que sobreviva a cambiar de módulo y volver dentro
// de la misma sesión del navegador, sin necesidad de subir este estado a
// App() ni tocar el resto de las vistas.
export function useDashboardFilters() {
  const [filters, setFilters] = useState(loadInitial);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
    } catch (err) {
      // Almacenamiento no disponible (modo privado, cuota excedida, etc).
    }
  }, [filters]);

  const setFilter = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  // Alterna un filtro on/off — usado por el cruce de datos al hacer clic
  // en un segmento de gráfico (si ya está activo el mismo valor, lo quita).
  const toggleFilter = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: prev[key] === value ? '' : value }));
  }, []);

  const setPeriod = useCallback((period, dateFrom = null, dateTo = null) => {
    setFilters((prev) => ({ ...prev, period, dateFrom, dateTo }));
  }, []);

  const clearAll = useCallback(() => setFilters(DEFAULT_FILTERS), []);

  const activeCount = useMemo(() => {
    let n = 0;
    if (filters.proveedor) n++;
    if (filters.ubicacion) n++;
    if (filters.tipoMovimiento) n++;
    if (filters.estadoPreservacion) n++;
    if (filters.period === 'custom' && (filters.dateFrom || filters.dateTo)) n++;
    return n;
  }, [filters]);

  return { filters, setFilter, toggleFilter, setPeriod, clearAll, activeCount };
}
