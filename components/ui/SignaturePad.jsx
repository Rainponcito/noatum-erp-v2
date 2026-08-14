import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eraser, Trash2, PenLine, Check, Upload, X, Maximize2, Minimize2 } from 'lucide-react';
import Button from './Button';
import ConfirmDialog from './ConfirmDialog';

const MODES = [
  { key: 'draw', label: 'Dibujar', icon: PenLine },
  { key: 'upload', label: 'Subir imagen', icon: Upload },
];

// Alto del lienzo dentro de la ventana de firma: compacto por defecto,
// bastante más alto al maximizar (fracción del alto real de pantalla, no
// un número fijo, para que se sienta "a pantalla casi completa" tanto en
// un celular chico como en una tablet).
const CANVAS_HEIGHT_NORMAL = 170;
const CANVAS_HEIGHT_MAX_VH = 0.45;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

// Redibuja la imagen (trazada, subida o pegada) sobre fondo blanco y la
// achica a un máximo razonable antes de guardar — una firma escaneada o un
// canvas a resolución retina (devicePixelRatio hasta 3x) puede pesar varios
// MB sin esto, que era la causa real de que "guardar" se sintiera lento
// (subir esos MB por una conexión de obra/bodega, y después el servidor
// tiene que volver a procesar esa misma imagen pesada al generar el PDF).
function normalizarFirma(dataUrl, maxDim = 380) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) { height = Math.round((height * maxDim) / width); width = maxDim; }
        else { width = Math.round((width * maxDim) / height); height = maxDim; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.src = dataUrl;
  });
}

// Firma por responsable. Cuando todavía no hay firma (o se pidió
// "Reemplazar"), en vez de dibujar directo en la fila compacta del listado
// (quedaba un lienzo minúsculo, difícil de usar con el dedo) se abre una
// ventana propia dedicada a firmar, con lienzo grande y un botón para
// maximizarla a casi pantalla completa — mejor todavía para firmar con
// precisión — y volver a minimizarla sin perder el trazo.
export default function SignaturePad({ value, disabled, onSave, onDelete, saving, compact = false, label }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const ctxRef = useRef(null);
  const pointsRef = useRef([]);
  const drawingRef = useRef(false);
  const fileInputRef = useRef(null);
  const [hasStroke, setHasStroke] = useState(false);
  const [reemplazando, setReemplazando] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [maximizado, setMaximizado] = useState(false);
  const [mode, setMode] = useState('draw');
  const [pendingDataUrl, setPendingDataUrl] = useState(null);
  const [confirmandoBorrado, setConfirmandoBorrado] = useState(false);

  // Se necesita una firma nueva cuando no hay ninguna todavía, o cuando el
  // usuario pidió explícitamente reemplazar la que ya existe.
  const mostrandoLienzo = !value || reemplazando;

  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const width = container.clientWidth;
    const height = maximizado ? Math.round(window.innerHeight * CANVAS_HEIGHT_MAX_VH) : CANVAS_HEIGHT_NORMAL;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    ctxRef.current = ctx;
  }, [maximizado]);

  useEffect(() => {
    if (!abierto || mode !== 'draw') return;
    setupCanvas();
    pointsRef.current = [];
    setHasStroke(false);
    const onResize = () => setupCanvas();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [abierto, mode, setupCanvas]);

  // Safari en iOS interpreta el arrastre del dedo sobre el canvas como un
  // gesto de scroll/swipe (incluso navega "atrás" si empieza cerca del
  // borde) y corta el trazo a mitad de camino. `touch-action: none` por
  // CSS no alcanza ahí: React registra los listeners de touch como
  // passive por defecto, así que un preventDefault() en JSX no hace nada.
  // Hace falta un listener nativo no-pasivo para que el navegador respete
  // el bloqueo del gesto.
  useEffect(() => {
    if (!abierto || mode !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stopScroll = (e) => e.preventDefault();
    canvas.addEventListener('touchstart', stopScroll, { passive: false });
    canvas.addEventListener('touchmove', stopScroll, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', stopScroll);
      canvas.removeEventListener('touchmove', stopScroll);
    };
  }, [abierto, mode]);

  // Cerrar con Escape y bloquear el scroll de fondo mientras la ventana de
  // firma está abierta — mismo criterio que el Modal genérico de la app.
  useEffect(() => {
    if (!abierto) return;
    const onKey = (e) => { if (e.key === 'Escape') handleCancelar(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  const getPos = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, pressure: e.pressure || 0.5 };
  };

  const handlePointerDown = (e) => {
    if (disabled) return;
    e.target.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    const p = getPos(e);
    pointsRef.current = [p];
    setHasStroke(true);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current) return;
    const ctx = ctxRef.current;
    if (!ctx) return;
    const p = getPos(e);
    const pts = pointsRef.current;
    pts.push(p);

    // Curva suave: en vez de unir el punto anterior con el actual con una
    // recta, se dibuja hasta el punto medio entre ambos usando el punto
    // anterior como control — el resultado es un trazo curvo continuo en
    // vez de una polilínea con quiebres visibles.
    if (pts.length >= 3) {
      const [p0, p1, p2] = pts.slice(-3);
      const mid1 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      const mid2 = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      ctx.lineWidth = Math.max(1.4, Math.min(4, p1.pressure * 4));
      ctx.beginPath();
      ctx.moveTo(mid1.x, mid1.y);
      ctx.quadraticCurveTo(p1.x, p1.y, mid2.x, mid2.y);
      ctx.stroke();
    }
  };

  const endStroke = () => {
    drawingRef.current = false;
    pointsRef.current = [];
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    setHasStroke(false);
  };

  const cerrarVentana = () => {
    setAbierto(false);
    setMaximizado(false);
    setMode('draw');
    setPendingDataUrl(null);
  };

  const handleGuardarTrazo = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = hasStroke ? await normalizarFirma(canvas.toDataURL('image/png')) : null;
    onSave?.(dataUrl);
    setReemplazando(false);
    cerrarVentana();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await readFileAsDataUrl(file);
      setPendingDataUrl(await normalizarFirma(raw));
    } catch {
      // Archivo inválido — se ignora, el usuario puede intentar de nuevo.
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGuardarCapturada = () => {
    onSave?.(pendingDataUrl || null);
    setReemplazando(false);
    cerrarVentana();
  };

  const handleSwitchMode = (m) => {
    setMode(m);
    setPendingDataUrl(null);
  };

  const handleAbrir = () => {
    if (disabled) return;
    setReemplazando(!!value);
    setAbierto(true);
  };

  const handleCancelar = () => {
    setReemplazando(false);
    cerrarVentana();
  };

  if (!mostrandoLienzo) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <div className={`${compact ? 'min-h-[58px] flex-1 rounded-xl p-2' : 'rounded-xl p-1.5'} border border-slate-200 bg-white shadow-inner dark:border-slate-700 dark:bg-slate-950 inline-flex items-center justify-center`}>
          <img src={value} alt="Firma" className={`${compact ? 'h-10' : 'h-12'} object-contain`} />
        </div>
        <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
          <Check size={14} /> Firma cargada
        </span>
        {!disabled && (
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" size="sm" icon={PenLine} onClick={handleAbrir}>Reemplazar</Button>
            <Button type="button" variant="danger" size="sm" icon={Trash2} onClick={() => setConfirmandoBorrado(true)} loading={saving}>Borrar firma</Button>
          </div>
        )}
        <ConfirmDialog
          open={confirmandoBorrado}
          tone="danger"
          title="Borrar firma"
          description="Se elimina la firma guardada de este rol. Esta acción no se puede deshacer."
          confirmLabel="Borrar firma"
          loadingLabel="Borrando…"
          loading={saving}
          onConfirm={() => { setConfirmandoBorrado(false); onDelete?.(); }}
          onCancel={() => setConfirmandoBorrado(false)}
        />
      </div>
    );
  }

  return (
    <>
      {disabled ? (
        <span className="text-xs font-semibold text-slate-450">Sin firma</span>
      ) : (
        <button
          type="button"
          onClick={handleAbrir}
          className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-3.5 text-xs font-bold text-slate-500 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400 dark:hover:border-blue-500 dark:hover:text-blue-400 cursor-pointer"
        >
          <PenLine size={15} /> Toca para firmar
        </button>
      )}

      {abierto && createPortal(
        <div
          // z-[90]: por encima del Protocolo Digital (z-[80], ver
          // ProtocoloDigitalModal.jsx), que es donde vive hoy el único
          // lugar que usa este componente — la firma tiene que poder
          // abrirse por encima de ese modal, no quedar atrapada debajo.
          className="fixed inset-0 z-[90] flex items-end justify-center overflow-y-auto bg-slate-900/60 dark:bg-slate-950/80 sm:items-center sm:p-4 animate-fade-in"
          onMouseDown={(e) => { if (e.target === e.currentTarget) handleCancelar(); }}
        >
          <div
            ref={containerRef}
            className={`w-full rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-premium-xl flex flex-col overflow-hidden animate-scale-in pb-[env(safe-area-inset-bottom)] sm:pb-0 transition-[max-width] duration-200 ${
              maximizado ? 'max-w-3xl max-h-[95vh]' : 'max-w-md max-h-[92vh]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 px-5 py-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 select-none">
                {label ? `Firma — ${label}` : 'Firma'}
              </h3>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setMaximizado((v) => !v)}
                  aria-label={maximizado ? 'Minimizar' : 'Maximizar'}
                  title={maximizado ? 'Minimizar' : 'Maximizar'}
                  className="rounded-full p-1.5 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {maximizado ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
                <button
                  type="button"
                  onClick={handleCancelar}
                  aria-label="Cerrar"
                  className="rounded-full p-1.5 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-3">
              <div className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
                {MODES.map(({ key, label: modeLabel, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSwitchMode(key)}
                    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                      mode === key
                        ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon size={12} /> {modeLabel}
                  </button>
                ))}
              </div>

              {mode === 'draw' && (
                <>
                  <canvas
                    ref={canvasRef}
                    className="w-full touch-none rounded-xl border border-slate-300 bg-white shadow-inner cursor-crosshair select-none dark:border-slate-700"
                    style={{ touchAction: 'none', overscrollBehavior: 'none' }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={endStroke}
                    onPointerLeave={endStroke}
                    onPointerCancel={endStroke}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="secondary" size="sm" icon={Eraser} onClick={handleClear}>Limpiar</Button>
                    <Button type="button" variant="confirm" size="sm" icon={Check} onClick={handleGuardarTrazo} loading={saving}>Guardar firma</Button>
                    <Button type="button" variant="ghost" size="sm" icon={X} onClick={handleCancelar}>Cancelar</Button>
                  </div>
                </>
              )}

              {mode === 'upload' && (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`flex ${maximizado ? 'h-[40vh]' : 'h-[170px]'} w-full items-center justify-center rounded-xl border border-dashed text-xs font-semibold transition-colors cursor-pointer ${
                      pendingDataUrl
                        ? 'border-emerald-400 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/10'
                        : 'border-slate-300 dark:border-slate-700 text-slate-450 hover:border-blue-400 hover:text-blue-500'
                    }`}
                  >
                    {pendingDataUrl ? (
                      <img src={pendingDataUrl} alt="Firma cargada" className="h-full object-contain p-1.5" />
                    ) : (
                      <span className="flex items-center gap-1.5"><Upload size={14} /> Elegir un archivo PNG o JPG</span>
                    )}
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={handleFileChange} />
                  <div className="flex flex-wrap gap-2">
                    {pendingDataUrl && <Button type="button" variant="secondary" size="sm" icon={Eraser} onClick={() => setPendingDataUrl(null)}>Quitar</Button>}
                    <Button type="button" variant="confirm" size="sm" icon={Check} onClick={handleGuardarCapturada} disabled={!pendingDataUrl} loading={saving}>Guardar firma</Button>
                    <Button type="button" variant="ghost" size="sm" icon={X} onClick={handleCancelar}>Cancelar</Button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
