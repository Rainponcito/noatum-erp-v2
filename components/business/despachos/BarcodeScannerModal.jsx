import React, { useEffect, useRef, useState } from 'react';
import { ScanLine, X } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';

// escanea el código de barras del ticket con la cámara — a diferencia de la
// IA leyendo la foto, un código de barras se decodifica exacto o no se
// decodifica, no hay lectura "casi bien". Sirve sobre todo para el PT Number,
// que suele estar codificado ahí.
export default function BarcodeScannerModal({ open, onClose, onScan }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function start() {
      setError('');
      setPlaying(false);
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        const reader = new BrowserMultiFormatReader();
        // facingMode "ideal" (no exacto): en el celular prioriza la cámara
        // trasera, pero en notebook/PC (sin cámara trasera) no falla — usa la
        // que haya. Con el valor exacto de antes, en desktop tiraba
        // OverconstrainedError y no arrancaba nunca, sin avisar bien por qué.
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } } },
          videoRef.current,
          (result) => {
            if (result && !cancelled) {
              onScan(result.getText());
            }
          }
        );
        if (cancelled) {
          controls.stop();
        } else {
          controlsRef.current = controls;
        }
      } catch (err) {
        if (cancelled) return;
        const mensajes = {
          NotAllowedError: 'Le negaste el permiso de cámara al navegador. Dale permiso y volvé a intentar.',
          NotFoundError: 'No se encontró ninguna cámara en este dispositivo.',
          NotReadableError: 'La cámara está siendo usada por otra aplicación.',
          OverconstrainedError: 'No se pudo configurar la cámara disponible.',
        };
        setError(mensajes[err?.name] || `No se pudo acceder a la cámara (${err?.message || err?.name || 'error desconocido'}).`);
      }
    }
    start();

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [open, onScan]);

  // iOS Safari puede rechazar el autoplay de la cámara en silencio (la
  // librería lo trata como un warning y sigue, sin avisar) — un toque
  // directo del usuario sí cuenta como gesto válido y casi siempre lo destraba
  function forzarPlay() {
    videoRef.current?.play().catch(() => {});
  }

  return (
    <Modal open={open} onClose={onClose} title="Escanear código de barras" subtitle="Apuntá al código de barras del ticket (abajo del número de Picking Ticket)." size="md">
      <div className="space-y-4">
        <button
          type="button"
          onClick={forzarPlay}
          className="relative block w-full overflow-hidden rounded-2xl bg-black"
        >
          <video
            ref={videoRef}
            className="aspect-[4/3] w-full object-cover"
            muted
            playsInline
            autoPlay
            onPlaying={() => setPlaying(true)}
          />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-px -translate-y-1/2 bg-rose-500/80" />
          {!playing && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-white">
              <ScanLine size={28} />
              <span className="text-sm font-extrabold">Tocá acá para activar la cámara</span>
            </div>
          )}
        </button>
        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <ScanLine size={14} /> Buscando código de barras…
        </div>
        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/20 dark:text-rose-300">{error}</div>}
        <div className="flex justify-end">
          <Button type="button" variant="secondary" icon={X} onClick={onClose}>Cancelar</Button>
        </div>
      </div>
    </Modal>
  );
}
