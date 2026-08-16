import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, useMotionValue } from 'framer-motion';
import { Send, Bot, X, AlertTriangle, Clock, Ban, Loader2, RotateCcw, FileSearch, ListChecks, MessageSquare, Lightbulb, FileText, Keyboard, Eraser } from 'lucide-react';
import { displayNoatumCode } from '@/lib/helpers';
import { protocolosService } from '@/lib/services/protocolosService';
import { guiasDespachoService } from '@/lib/services/guiasDespachoService';
import { recepcionesService } from '@/lib/services/recepcionesService';
import { actividadService } from '@/lib/services/actividadService';
import { responderDeterministico, buildResumenContexto, parseNumeroGuiaBuscado, formatGuiaResultado, EJEMPLOS_CONSULTA } from '@/lib/ai/preservacionAssistant';
import { useAIAssistantContext, VIEW_LABELS } from './AIAssistantContext';

// Asistente de IA flotante — un único componente reutilizable montado
// una sola vez en app/page.js (nunca se duplica por pantalla). Visible
// en toda la app; si hay un Protocolo Digital abierto (ver
// AIAssistantContext + el useEffect en ProtocoloDigitalModal.jsx),
// muestra acciones rápidas específicas de ese protocolo además del chat
// general. Primero intenta el enrutador determinístico local (sin red,
// sin costo); si no reconoce la consulta, recién ahí llama a
// `/api/ia/consulta` (AIService → OpenAI, solo si OPENAI_API_KEY está
// configurada en el servidor).
//
// z-[60]: a propósito por ENCIMA de los modales normales (z-50, ver
// components/ui/Modal.jsx) para que se pueda abrir el asistente incluso
// con un Protocolo Digital abierto — pero por debajo del toast global
// (z-[9999]) y del visor de fotos a pantalla completa (z-[100]).

// Ejemplos de consulta por rol — mismo componente, mismo endpoint, solo
// cambian las sugerencias que se muestran (el prompt de sistema real que
// decide qué puede/no puede hacer la IA se elige en el backend según el
// rol autenticado, ver lib/ai/AIService.js).
const EJEMPLOS_POR_ROL = {
  admin: [
    '¿Cómo asigno el rol de Preservación a un usuario?',
    '¿Qué opciones de configuración tengo disponibles?',
    'Resume la actividad reciente de auditoría',
  ],
  operador: [
    '¿Qué materiales tienen stock bajo?',
    '¿Qué hay en el patio P2-C?',
    '¿Cuáles son los materiales más despachados?',
    'Resume los despachos de esta semana',
  ],
};

// Saludo de bienvenida por rol — mismo criterio que EJEMPLOS_POR_ROL,
// para que el estado vacío se sienta orientado a la pantalla/rol real
// del usuario en vez de un texto genérico.
const SALUDO_POR_ROL = {
  admin: '¡Hola! ¿En qué te ayudo? Pregúntame por usuarios, configuración o cualquier otra cosa.',
  operador: '¡Hola! ¿En qué te ayudo? Pregúntame por materiales, stock, recepciones, despachos o lo que necesites.',
  preservacion: '¡Hola! ¿En qué te ayudo? Pregúntame por protocolos, vencimientos, evidencia o lo que necesites.',
};

const ACCIONES_PROTOCOLO = [
  { key: 'completo', label: 'Analizar protocolo actual', icon: FileSearch },
  { key: 'faltantes', label: 'Detectar actividades faltantes', icon: ListChecks },
  { key: 'observaciones', label: 'Revisar observaciones', icon: MessageSquare },
  { key: 'recomendaciones', label: 'Generar recomendaciones', icon: Lightbulb },
  { key: 'resumen', label: 'Crear resumen ejecutivo', icon: FileText },
];

function mapErrorEstado(status, code) {
  if (status === 503 || code === 'AI_NOT_CONFIGURED' || code === 'NOT_CONFIGURED') return 'config';
  if (status === 504 || code === 'TIMEOUT') return 'timeout';
  if (status === 429 || code === 'RATE_LIMITED') return 'rate-limit';
  return 'error';
}

async function llamarIA(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'No se pudo completar la consulta.');
    err.estado = mapErrorEstado(res.status, data.code);
    throw err;
  }
  return data;
}

function ErrorBubble({ estado, retry }) {
  const CONFIG = {
    config: { icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-400', texto: 'IA pendiente de configuración.' },
    timeout: { icon: Clock, tone: 'text-amber-600 dark:text-amber-400', texto: 'La IA tardó demasiado en responder.' },
    'rate-limit': { icon: Ban, tone: 'text-amber-600 dark:text-amber-400', texto: 'Demasiadas consultas por ahora. Espera unos segundos.' },
    error: { icon: AlertTriangle, tone: 'text-rose-600 dark:text-rose-400', texto: 'No se pudo completar la consulta.' },
  };
  const cfg = CONFIG[estado] || CONFIG.error;
  const Icon = cfg.icon;
  return (
    <div className="space-y-1.5">
      <span className={`flex items-center gap-1.5 font-bold ${cfg.tone}`}><Icon size={13} /> {cfg.texto}</span>
      {retry && (
        <button type="button" onClick={retry} className="flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
          <RotateCcw size={11} /> Reintentar
        </button>
      )}
    </div>
  );
}

const CAMPO_TITULOS = {
  resumen: 'Resumen ejecutivo',
  inconsistencias: 'Inconsistencias detectadas',
  actividades_faltantes: 'Actividades faltantes',
  observaciones_revisadas: 'Revisión de observaciones',
  recomendaciones: 'Recomendaciones',
};

function ListaOTexto({ campo, valor }) {
  if (Array.isArray(valor)) {
    if (!valor.length) return <p className="text-slate-450 italic">Sin hallazgos en esta categoría.</p>;
    return (
      <ul className="list-disc space-y-1 pl-4">
        {valor.map((v, i) => <li key={i}>{v}</li>)}
      </ul>
    );
  }
  return <p>{valor}</p>;
}

// Acción "completo" muestra las 5 categorías juntas; el resto muestra
// solo el campo pedido — mismo resultado ya obtenido (ver
// `obtenerAnalisis`), sin volver a llamar a la IA.
function AnalisisContenido({ analisis, campo }) {
  const campos = campo === 'completo'
    ? ['resumen', 'inconsistencias', 'actividades_faltantes', 'observaciones_revisadas', 'recomendaciones']
    : [campo];
  return (
    <div className="space-y-2.5">
      {campos.map((c) => (
        <div key={c}>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-blue-500">{CAMPO_TITULOS[c]}</p>
          <div className="text-xs">
            <ListaOTexto campo={c} valor={analisis[c]} />
          </div>
        </div>
      ))}
    </div>
  );
}

const AI_FAB_SIZE = 56; // h-14/w-14
const AI_FAB_MARGIN = 8;
const AI_FAB_STORAGE_KEY = 'noatum_erp_ai_fab_pos';

function clampFabPos(p) {
  const maxLeft = Math.max(AI_FAB_MARGIN, window.innerWidth - AI_FAB_SIZE - AI_FAB_MARGIN);
  const maxTop = Math.max(AI_FAB_MARGIN, window.innerHeight - AI_FAB_SIZE - AI_FAB_MARGIN);
  return {
    left: Math.min(Math.max(p.left, AI_FAB_MARGIN), maxLeft),
    top: Math.min(Math.max(p.top, AI_FAB_MARGIN), maxTop),
  };
}

// Botón de IA en mobile: círculo flotante que se arrastra y se queda
// donde el usuario lo suelte (tipo AssistiveTouch de iPhone), recordado
// por dispositivo. Reemplaza al botón fijo dentro de BottomNavBar — como
// ahora la persona misma elige dónde ponerlo, ya no hace falta un lugar
// "seguro" fijo que garantice no taparlo nunca: si tapa algo, se arrastra
// una vez a otro lado y queda ahí para siempre.
function AIFabButton({ open, setOpen }) {
  const [pos, setPos] = useState(null);
  const draggedRef = useRef(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  useEffect(() => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(AI_FAB_STORAGE_KEY) || 'null'); } catch { /* ignora */ }
    const defaultPos = { left: window.innerWidth - AI_FAB_SIZE - 16, top: window.innerHeight - AI_FAB_SIZE - 160 };
    setPos(clampFabPos(saved || defaultPos));
    const onResize = () => setPos((prev) => (prev ? clampFabPos(prev) : prev));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!pos) return null;

  const constraints = {
    left: AI_FAB_MARGIN - pos.left,
    right: window.innerWidth - AI_FAB_SIZE - AI_FAB_MARGIN - pos.left,
    top: AI_FAB_MARGIN - pos.top,
    bottom: window.innerHeight - AI_FAB_SIZE - AI_FAB_MARGIN - pos.top,
  };

  return (
    <motion.button
      type="button"
      drag
      dragMomentum={false}
      dragElastic={0}
      dragConstraints={constraints}
      style={{ x, y, left: pos.left, top: pos.top, touchAction: 'none' }}
      onDragStart={() => { draggedRef.current = false; }}
      onDrag={(_e, info) => {
        if (Math.hypot(info.offset.x, info.offset.y) > 6) draggedRef.current = true;
      }}
      onDragEnd={() => {
        const next = clampFabPos({ left: pos.left + x.get(), top: pos.top + y.get() });
        x.set(0);
        y.set(0);
        setPos(next);
        try { localStorage.setItem(AI_FAB_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignora */ }
      }}
      onClick={() => { if (!draggedRef.current) setOpen((v) => !v); }}
      aria-label={open ? 'Cerrar asistente de IA' : 'Abrir asistente de IA'}
      className="md:hidden fixed z-[60] flex h-14 w-14 min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-premium-xl active:scale-90"
    >
      {open ? <X size={22} /> : <Bot size={22} className="relative" />}
    </motion.button>
  );
}

export default function AIAssistantWidget({ statuses = [], ejecuciones = [], items = [], movimientos = [], user }) {
  const [query, setQuery] = useState('');
  const [historial, setHistorial] = useState([]);
  const [protocolos, setProtocolos] = useState([]);
  const [guias, setGuias] = useState([]);
  const [recepciones, setRecepciones] = useState([]);
  const [ranking, setRanking] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const analisisCacheRef = useRef({});
  // El abierto/cerrado vive en el contexto (no acá) para que el botón de
  // mobile, anclado dentro de BottomNavBar, también pueda abrir el panel.
  const { view, activeProtocolo, open, setOpen } = useAIAssistantContext();

  // Portalea todo (botón + panel) directo a <body> — ver el comentario
  // largo más abajo, junto al createPortal, sobre por qué. document no
  // existe durante el render en el servidor, así que el portal recién
  // se activa después de montar en el cliente.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    protocolosService.listar().then((data) => { if (!cancelled) setProtocolos(data); }).catch(() => {});
    // Best-effort: solo admin/operador tienen acceso a Guías a chequear
    // (MODULE_ACCESS['guias-despacho']) — para preservación esto 403 y
    // simplemente no suma ese dato al resumen, sin romper nada.
    guiasDespachoService.listar().then((data) => { if (!cancelled) setGuias(data); }).catch(() => {});
    // Un "N° de guía" puede vivir en Recepciones (guía de despacho con la
    // que llegó un material) en vez de en Guías a chequear (que es el
    // chequeo físico de la guía en sí) — sin esto, buscar "la guía X"
    // fallaba siempre que el N° correspondiera a una recepción ya
    // procesada y no a una guía pendiente de chequear.
    recepcionesService.listar().then((data) => { if (!cancelled) setRecepciones(data); }).catch(() => {});
    // Best-effort igual que Guías: Preservación no tiene acceso a este
    // reporte (MODULE_ACCESS['ranking']), así que para ese rol esto 403 y
    // el resumen simplemente sigue sin la línea de "Avance por turno".
    actividadService.getRanking('semana').then((data) => { if (!cancelled) setRanking(data); }).catch(() => {});
    return () => { cancelled = true; };
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [historial, enviando]);

  // Cada vez que se entra a un protocolo se invalida su caché de
  // análisis — evita mostrar un análisis desactualizado si el usuario
  // volvió a abrir el mismo protocolo después de editarlo, sin volver a
  // llamar a la IA en cada click de una acción rápida distinta dentro de
  // la misma apertura (eso sí reutiliza el resultado ya obtenido).
  useEffect(() => {
    if (activeProtocolo?.id) delete analisisCacheRef.current[activeProtocolo.id];
  }, [activeProtocolo?.id]);

  // Foco automático al abrir — que se pueda empezar a escribir de una,
  // sin tener que hacer un click extra en el campo de texto.
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 150);
      return () => clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const contexto = useMemo(() => ({ statuses, ejecuciones, protocolos, items, movimientos, guias, recepciones, ranking }), [statuses, ejecuciones, protocolos, items, movimientos, guias, recepciones, ranking]);

  const handleEnviar = useCallback(async (texto) => {
    const pregunta = (texto ?? query).trim();
    if (!pregunta || enviando) return;
    setQuery('');
    setHistorial((prev) => [...prev, { pregunta, tipo: 'usuario' }]);

    // Búsqueda de N° de guía: se resuelve con datos pedidos FRESCOS en
    // este momento (nunca con lo que haya prefetcheado el panel al
    // abrirse) — Recepciones puede ser una tabla grande/vieja, y ese
    // prefetch en segundo plano podía no haber terminado todavía cuando
    // la persona ya había escrito y mandado la pregunta, dando un falso
    // "no encontré nada" aunque la guía sí estuviera cargada (bug real,
    // confirmado por el usuario: la guía SÍ existía en Recepciones).
    const numeroGuiaBuscado = parseNumeroGuiaBuscado(pregunta);
    if (numeroGuiaBuscado) {
      setEnviando(true);
      try {
        const [guiasFrescas, recepcionesFrescas] = await Promise.all([
          guiasDespachoService.listar().catch(() => guias),
          recepcionesService.listar({ query: numeroGuiaBuscado }).catch(() => recepciones),
        ]);
        const respuestaLocal = formatGuiaResultado(numeroGuiaBuscado, { guias: guiasFrescas, recepciones: recepcionesFrescas, movimientos });
        setHistorial((prev) => [...prev, { pregunta, respuesta: respuestaLocal, origen: 'local', tipo: 'respuesta' }]);
      } finally {
        setEnviando(false);
      }
      return;
    }

    const respuestaLocal = responderDeterministico(pregunta, contexto);
    if (respuestaLocal) {
      setHistorial((prev) => [...prev, { pregunta, respuesta: respuestaLocal, origen: 'local', tipo: 'respuesta' }]);
      return;
    }

    setEnviando(true);
    try {
      const resumen = buildResumenContexto({ ...contexto, vista: VIEW_LABELS[view] || null, ruta: view });
      // Memoria real de la conversación: los últimos intercambios reales,
      // INCLUYENDO las respuestas locales/determinísticas (ej. "no
      // encontré ninguna guía con el N° X") — antes se excluían de la
      // memoria por venir del enrutador local y no de la IA, así que un
      // "sí está" de seguimiento le llegaba al modelo sin ningún rastro
      // de qué se había buscado, y contestaba cualquier cosa (ver
      // captura del usuario: tiró un resumen genérico sin relación).
      const historialParaIA = historial
        .filter((h) => h.tipo === 'respuesta' && (h.origen === 'ia' || h.origen === 'local') && h.respuesta?.text)
        .slice(-4)
        .flatMap((h) => [
          { role: 'user', content: h.pregunta },
          { role: 'assistant', content: h.respuesta.text },
        ]);
      const data = await llamarIA('/api/ia/consulta', { pregunta, resumen, historial: historialParaIA });
      setHistorial((prev) => [...prev, { pregunta, respuesta: { text: data.texto }, origen: 'ia', tipo: 'respuesta' }]);
    } catch (err) {
      setHistorial((prev) => [...prev, { pregunta, estadoError: err.estado || 'error', retry: () => handleEnviar(pregunta), tipo: 'respuesta' }]);
    } finally {
      setEnviando(false);
    }
  }, [query, enviando, contexto, view, historial, guias, recepciones]);

  const obtenerAnalisis = useCallback(async (protocoloId) => {
    if (analisisCacheRef.current[protocoloId]) return analisisCacheRef.current[protocoloId];
    const data = await llamarIA(`/api/protocolos/${protocoloId}/analizar-ia`, {});
    analisisCacheRef.current[protocoloId] = data;
    return data;
  }, []);

  const handleAccionProtocolo = useCallback(async (accion) => {
    if (!activeProtocolo || enviando) return;
    if (accion.key === 'libre') {
      inputRef.current?.focus();
      return;
    }
    setHistorial((prev) => [...prev, { pregunta: accion.label, tipo: 'usuario' }]);
    setEnviando(true);
    try {
      const analisis = await obtenerAnalisis(activeProtocolo.id);
      setHistorial((prev) => [...prev, { pregunta: accion.label, analisis, campo: accion.key, origen: 'analisis', tipo: 'respuesta' }]);
    } catch (err) {
      setHistorial((prev) => [...prev, { pregunta: accion.label, estadoError: err.estado || 'error', retry: () => handleAccionProtocolo(accion), tipo: 'respuesta' }]);
    } finally {
      setEnviando(false);
    }
  }, [activeProtocolo, enviando, obtenerAnalisis]);

  const handleLimpiar = useCallback(() => {
    setHistorial([]);
    inputRef.current?.focus();
  }, []);

  if (!mounted || !user) return null;

  const vistaLabel = activeProtocolo ? `Protocolo ${activeProtocolo.numero}` : VIEW_LABELS[view];

  // Portal directo a <body>: este widget vive dentro del árbol normal de
  // la página (adentro de PullToRefresh, ver AppShell.jsx), cuyo wrapper
  // de contenido siempre trae un `transform` inline puesto (aunque sea
  // translateY(0px), para animar el gesto de tirar-para-refrescar) — eso
  // le crea un "containing block" nuevo a cualquier descendiente `fixed`,
  // así que el botón/panel de acá quedaría atrapado ahí adentro en vez de
  // posicionarse contra la pantalla real (mismo bug que tenía Modal.jsx).
  return createPortal((
    <>
      {/* Mobile en el caso normal: el toggle vive arriba, en el header
          (ver Header.jsx, agrupado junto al tema y la presencia) — no
          hace falta un botón acá. Con un Protocolo Digital abierto el
          header queda tapado por ese modal (z-30 contra z-[80]), así que
          ahí sí hace falta un disparador propio: el círculo flotante
          arrastrable (AIFabButton, definido arriba), que además sirve
          para no taparse con nada del propio protocolo. Escritorio: sin
          cambios, sigue siendo un círculo fijo abajo a la derecha (o
          arriba a la derecha con protocolo abierto). */}
      {activeProtocolo && <AIFabButton open={open} setOpen={setOpen} />}

      {activeProtocolo ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Cerrar asistente de IA' : 'Abrir asistente de IA'}
          className="hidden md:flex fixed z-[60] h-14 w-14 min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-premium-xl hover:from-blue-600 hover:to-indigo-700 transition-all active:scale-90 md:right-6 md:top-6"
        >
          {open ? <X size={22} /> : <Bot size={22} className="relative" />}
        </button>
      ) : (
        // En desktop/tablet era un simple círculo sin texto abajo a la
        // derecha — fácil de pasar por alto contra una pantalla de ERP con
        // mucho contenido. Ahora es una píldora con ícono + texto, mismo
        // lugar, mucho más fácil de notar de reojo.
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Cerrar asistente de IA' : 'Abrir asistente de IA'}
          className="hidden md:flex fixed z-[60] right-6 bottom-6 h-14 min-h-[48px] items-center gap-2 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 pl-4 pr-5 text-white shadow-premium-xl hover:from-blue-600 hover:to-indigo-700 transition-all active:scale-95"
        >
          {/* Antes tenía un anillo animate-ping para llamar la atención —
              esa animación escala el elemento entero, y sobre una píldora
              ancha (no el círculo chico de antes) se veía como un blob
              azul gigante en algún frame de la animación. Se saca: la
              píldora con ícono + texto ya es bastante más notoria que el
              círculo pelado original, no hace falta el pulso encima. */}
          {open ? <X size={20} /> : <Bot size={20} />}
          <span className="text-sm font-bold whitespace-nowrap">{open ? 'Cerrar' : 'Asistente IA'}</span>
        </button>
      )}

      {open && (
        <>
          {/* Fondo semitransparente solo en mobile — toque para cerrar,
              igual que un bottom sheet nativo; en escritorio el panel
              lateral no bloquea el resto de la pantalla. */}
          <div className="fixed inset-0 z-[59] bg-slate-950/40 md:hidden" onClick={() => setOpen(false)} />

          <div
            className="fixed z-[60] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-premium-xl animate-scale-in
              inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] max-h-[70vh] rounded-t-3xl
              md:inset-x-auto md:right-6 md:top-6 md:bottom-6 md:max-h-none md:w-[400px] md:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3.5 shrink-0">
              <div className="min-w-0 flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15">
                  <Bot size={15} className="text-white" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">Asistente de IA</h3>
                  {vistaLabel && <p className="truncate text-[10px] font-semibold text-blue-100">{vistaLabel}</p>}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {historial.length > 0 && (
                  <button type="button" onClick={handleLimpiar} aria-label="Limpiar conversación" title="Limpiar conversación" className="rounded-full h-9 w-9 flex items-center justify-center text-white/80 hover:bg-white/15 hover:text-white transition-colors cursor-pointer">
                    <Eraser size={16} />
                  </button>
                )}
                <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar" className="rounded-full h-9 w-9 flex items-center justify-center text-white/80 hover:bg-white/15 hover:text-white transition-colors cursor-pointer">
                  <X size={18} />
                </button>
              </div>
            </div>

            {activeProtocolo && (
              <div className="flex flex-wrap gap-1.5 border-b border-slate-100 dark:border-slate-800 px-4 py-2.5">
                {[...ACCIONES_PROTOCOLO, { key: 'libre', label: 'Hacer una pregunta libre', icon: Keyboard }].map((accion) => {
                  const Icon = accion.icon;
                  return (
                    <button
                      key={accion.key}
                      type="button"
                      disabled={enviando}
                      onClick={() => handleAccionProtocolo(accion)}
                      className="flex items-center gap-1.5 rounded-full border border-slate-250 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 min-h-[36px] text-[10px] font-semibold text-slate-600 dark:text-slate-400 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Icon size={12} /> {accion.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-4 py-3 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800">
              {historial.length === 0 ? (
                <>
                  <div className="flex flex-col items-center justify-center py-5 gap-2.5 text-center">
                    <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-blue-500/15 to-indigo-500/15 text-blue-600 dark:text-blue-400">
                      <Bot size={22} />
                    </span>
                    <p className="max-w-[220px] text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {activeProtocolo
                        ? 'Usa una acción rápida o pregúntame sobre este protocolo.'
                        : (SALUDO_POR_ROL[user?.role] || 'Pregúntame lo que necesites: sobre esta pantalla, el sistema o cualquier otra cosa.')}
                    </p>
                  </div>
                  {!activeProtocolo && (
                    <div className="grid grid-cols-1 gap-1.5">
                      {(EJEMPLOS_POR_ROL[user?.role] || EJEMPLOS_CONSULTA).map((ej) => (
                        <button key={ej} type="button" onClick={() => handleEnviar(ej)}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[36px] text-left text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:border-blue-500 hover:bg-blue-50/60 dark:hover:bg-blue-500/5 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer">
                          {ej}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                historial.map((h, idx) => (
                  h.tipo === 'usuario' ? (
                    <div key={idx} className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-br from-blue-600 to-indigo-600 text-white px-3.5 py-2 text-xs font-semibold w-fit shadow-sm">{h.pregunta}</div>
                  ) : (
                    <div key={idx} className="mr-auto flex max-w-[92%] items-start gap-2">
                      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500/15 to-indigo-500/15 text-blue-600 dark:text-blue-400">
                        <Bot size={13} />
                      </span>
                      <div className="rounded-2xl rounded-tl-sm bg-slate-100 dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 w-fit">
                        {h.estadoError ? (
                          <ErrorBubble estado={h.estadoError} retry={h.retry} />
                        ) : h.origen === 'analisis' ? (
                          <AnalisisContenido analisis={h.analisis} campo={h.campo} />
                        ) : (
                          <>
                            {h.origen === 'ia' && (
                              <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-blue-500"><Bot size={11} /> Generado por IA</p>
                            )}
                            <p className="font-semibold">{h.respuesta.text}</p>
                            {h.respuesta.items && (
                              <ul className="mt-2 space-y-1">
                                {h.respuesta.items.slice(0, 6).map((it, i) => (
                                  <li key={i} className="font-mono text-[10px]">{displayNoatumCode(it.item)} — {it.item.descripcion} <span className="text-slate-450 font-sans">({it.detalle})</span></li>
                                ))}
                              </ul>
                            )}
                            {h.respuesta.tabla && (
                              <ul className="mt-2 space-y-1">
                                {h.respuesta.tabla.slice(0, 6).map((row, i) => (
                                  <li key={i} className="text-[10px]">{row.proveedor}: <strong>{row.cantidad}</strong></li>
                                ))}
                              </ul>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )
                ))
              )}
              {enviando && (
                <div className="mr-auto flex items-center gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500/15 to-indigo-500/15 text-blue-600 dark:text-blue-400">
                    <Bot size={13} />
                  </span>
                  <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm bg-slate-100 dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-500 w-fit">
                    <Loader2 size={13} className="animate-spin" /> Pensando…
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 p-3">
              <div className="flex items-center gap-1.5 rounded-full border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-4 pr-1.5 py-1.5 transition-colors focus-within:border-blue-500">
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Escribe tu consulta…"
                  onKeyDown={(e) => e.key === 'Enter' && handleEnviar()}
                  disabled={enviando}
                  className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-slate-900 dark:text-slate-100 outline-none placeholder:font-normal placeholder:text-slate-400 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  onClick={() => handleEnviar()}
                  disabled={enviando || !query.trim()}
                  aria-label="Enviar consulta"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Send size={15} />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  ), document.body);
}
