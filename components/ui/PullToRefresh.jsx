"use client";

import React, { useCallback, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

const PULL_THRESHOLD = 68;
const MAX_PULL = 110;
const RESISTANCE = 0.5; // el contenido se mueve menos que el dedo, como en iOS

// Tirar hacia abajo desde arriba de la página para recargar datos —
// como cualquier app nativa. Solo se activa si el gesto arranca con el
// scroll de la página en el tope (window.scrollY === 0): si la persona
// ya está scrolleando una lista hacia abajo, esto no debe interferir.
// `onRefresh` es la misma función que ya usa la sincronización en
// tiempo real (refreshData en app/page.js) — no hay una recarga
// "distinta" para el gesto, es la misma fuente de verdad.
export default function PullToRefresh({ onRefresh, disabled = false, children }) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef(0);
  const trackingRef = useRef(false);

  const handleTouchStart = useCallback((e) => {
    if (disabled || refreshing) return;
    if (window.scrollY > 0) { trackingRef.current = false; return; }
    trackingRef.current = true;
    startYRef.current = e.touches[0].clientY;
    setDragging(true);
  }, [disabled, refreshing]);

  const handleTouchMove = useCallback((e) => {
    if (!trackingRef.current || refreshing) return;
    const dy = e.touches[0].clientY - startYRef.current;
    if (dy <= 0) {
      setPull(0);
      return;
    }
    if (window.scrollY > 0) {
      // Empezó arriba de todo pero mientras tanto se hizo scroll (ej.
      // el "rebote" elástico del navegador) — cancelar, no es nuestro gesto.
      trackingRef.current = false;
      setPull(0);
      return;
    }
    e.preventDefault();
    setPull(Math.min(MAX_PULL, dy * RESISTANCE));
  }, [refreshing]);

  const handleTouchEnd = useCallback(async () => {
    if (!trackingRef.current) return;
    trackingRef.current = false;
    setDragging(false);
    if (pull >= PULL_THRESHOLD) {
      setRefreshing(true);
      setPull(PULL_THRESHOLD);
      try {
        await onRefresh?.();
      } finally {
        setRefreshing(false);
        setPull(0);
      }
    } else {
      setPull(0);
    }
  }, [pull, onRefresh]);

  const indicatorProgress = Math.min(1, pull / PULL_THRESHOLD);

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => { trackingRef.current = false; setDragging(false); setPull(0); }}
    >
      <div
        className="flex items-center justify-center overflow-hidden"
        style={{
          height: pull,
          transition: dragging ? 'none' : 'height 220ms cubic-bezier(0.32,0.72,0,1)',
        }}
      >
        <div
          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-slate-900/90 text-slate-300 shadow-lg"
          style={{
            opacity: indicatorProgress,
            transform: `scale(${0.6 + indicatorProgress * 0.4})`,
          }}
        >
          <RefreshCw
            size={15}
            strokeWidth={2.25}
            className={refreshing ? 'animate-spin' : ''}
            style={!refreshing ? { transform: `rotate(${indicatorProgress * 220}deg)` } : undefined}
          />
        </div>
      </div>
      <div
        style={{
          transform: `translateY(${refreshing ? PULL_THRESHOLD * 0.15 : pull * 0.15}px)`,
          transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.32,0.72,0,1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
