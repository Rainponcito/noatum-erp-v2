import React, { useState, useEffect } from 'react';
import Modal from './Modal';
import Button from './Button';
import { DEFAULT_HEADERS } from '@/lib/constants';

export default function HeadersConfigModal({ open, onClose, customHeaders, onSave }) {
  const [localHeaders, setLocalHeaders] = useState({ ...customHeaders });

  const [prevOpen, setPrevOpen] = useState(open);
  const [prevCustomHeaders, setPrevCustomHeaders] = useState(customHeaders);
  
  if (open !== prevOpen || customHeaders !== prevCustomHeaders) {
    setPrevOpen(open);
    setPrevCustomHeaders(customHeaders);
    if (open) {
      setLocalHeaders({ ...customHeaders });
    }
  }

  if (!open) return null;

  const keyLabels = {
    id: "Código Noatum",
    descripcion: "Descripción",
    proveedor: "Proveedor",
    tag: "TAG",
    itemCode: "Item Code",
    unidad: "Unidad",
    ubicacion: "Ubicación",
    custodia: "Custodia",
    estado: "Estado Ítem",
    tipoResguardo: "Tipo de Resguardo",
    frecuencia: "Frecuencia",
    stock: "Stock Bodega",
    estadoStock: "Estado Stock",
    estadoPreservacion: "Preservación",
    proximoCheck: "Próximo Chequeo",
    guia: "Guía",
    ordenCompra: "Orden de Compra",
    fmr: "FMR",
    pickingTicket: "Picking Ticket",
    observaciones: "Observaciones",
    fecha: "Fecha",
    hora: "Hora",
    usuario: "Usuario",
    cantidad: "Cantidad",
    stockAnterior: "Stock Anterior",
    stockResultante: "Stock Resultante"
  };

  return (
    <Modal open={open} onClose={onClose} title="Personalizar Encabezados" size="lg" subtitle="Modifica los nombres de las columnas a continuación. Los cambios se aplicarán de inmediato.">
      <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Object.entries(keyLabels).map(([key, defaultLabel]) => (
            <div key={key} className="flex flex-col gap-1.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/20">
              <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 font-mono select-none">{defaultLabel} (Original)</span>
              <input
                type="text"
                value={localHeaders[key] || ''}
                onChange={(e) => setLocalHeaders(prev => ({ ...prev, [key]: e.target.value.toUpperCase() }))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
                placeholder={DEFAULT_HEADERS[key]}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-3 border-t border-slate-150 dark:border-slate-800 pt-4">
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="confirm" onClick={() => { onSave(localHeaders); onClose(); }}>Guardar Encabezados</Button>
      </div>
    </Modal>
  );
}
