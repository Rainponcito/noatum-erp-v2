"use client";

import React, { useState } from 'react';

// Diagnóstico TEMPORAL, visible en pantalla sin necesitar herramientas de
// desarrollador — para poder ver, desde el celular, cuánto tarda cada
// pedido de refreshData() por separado. Sacar una vez que se identifique
// la causa real de la lentitud reportada (ver lib/hooks/useAppData.js).
export default function LoadTimingsOverlay({ timings }) {
  const [open, setOpen] = useState(true);
  if (!timings) return null;

  const rows = [
    ['Materiales', timings.items],
    ['Ejecuciones', timings.ejecuciones],
    ['Movimientos', timings.movimientos],
    ['Catálogos', timings.catalogos],
    ['Status', timings.status],
    ['Validaciones', timings.validaciones],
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
          {rows.map(([label, t]) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '1px 0', color: t.ok ? '#e2e8f0' : '#f87171' }}>
              <span>{label}{t.count != null ? ` (${t.count})` : ''}</span>
              <span>{t.ok ? `${t.ms}ms` : `ERROR ${t.ms}ms`}</span>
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
