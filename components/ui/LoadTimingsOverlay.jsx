"use client";

import React, { useState } from 'react';

// Diagnóstico visible en pantalla sin necesitar herramientas de
// desarrollador — para poder ver, desde el celular, cuánto de la carga es
// trabajo real en Supabase vs. red entre el dispositivo y Vercel (ver
// lib/hooks/useAppData.js y app/api/app-data/route.js).
export default function LoadTimingsOverlay({ timings }) {
  const [open, setOpen] = useState(true);
  if (!timings) return null;

  const countRows = [
    ['Materiales', timings.items],
    ['Ejecuciones', timings.ejecuciones],
    ['Movimientos', timings.movimientos],
  ];

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 8,
        left: 8,
        zIndex: 99999,
        fontFamily: 'monospace',
        fontSize: 11,
        background: 'rgba(15,23,42,0.95)',
        color: '#e2e8f0',
        borderRadius: 8,
        border: '1px solid #334155',
        boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
        maxWidth: 280,
      }}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '100%',
          textAlign: 'left',
          padding: '6px 10px',
          background: 'transparent',
          border: 'none',
          color: '#facc15',
          fontWeight: 'bold',
          fontFamily: 'monospace',
          fontSize: 11,
          cursor: 'pointer',
        }}
      >
        ⏱ Carga: {timings.totalMs}ms {open ? '▲' : '▼'}
      </button>
      {open && (
        <div style={{ padding: '0 10px 8px 10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '1px 0', color: timings.appData?.ok ? '#e2e8f0' : '#f87171' }}>
            <span>Servidor (Supabase)</span>
            <span>{timings.appData?.serverMs != null ? `${timings.appData.serverMs}ms` : '—'}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '1px 0', color: '#94a3b8' }}>
            <span>Red (ida y vuelta)</span>
            <span>{timings.appData?.serverMs != null ? `${Math.max(0, timings.appData.ms - timings.appData.serverMs)}ms` : `${timings.appData?.ms}ms`}</span>
          </div>
          {countRows.map(([label, t]) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '1px 0', color: '#e2e8f0' }}>
              <span>{label}</span>
              <span>{t?.count != null ? t.count : '—'}</span>
            </div>
          ))}
          <div style={{ marginTop: 4, paddingTop: 4, borderTop: '1px solid #334155', color: '#94a3b8', fontSize: 10 }}>
            {timings.at?.slice(11, 19)}
          </div>
        </div>
      )}
    </div>
  );
}
