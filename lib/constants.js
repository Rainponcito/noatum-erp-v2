export const DEFAULT_HEADERS = {
  id: "CODIGO NOATUM",
  descripcion: "DESCRIPCION",
  proveedor: "PROVEEDOR",
  tag: "TAG",
  itemCode: "ITEM CODE",
  unidad: "UNIDAD",
  ubicacion: "UBICACION",
  custodia: "CUSTODIA",
  estado: "ESTADO",
  tipoResguardo: "TIPO DE RESGUARDO",
  frecuencia: "FRECUENCIA",
  tipoTarea: "TIPO DE TAREA",
  responsable: "RESPONSABLE",
  observaciones: "OBSERVACIONES",
  registro: "REGISTRO",
  fmr: "FMR",
  pickingTicket: "PICKING TICKET",
  fecha: "FECHA",
  hora: "HORA",
  usuario: "USUARIO",
  cantidad: "CANTIDAD",
  guia: "GUIA",
  ordenCompra: "ORDEN DE COMPRA",
  idMovimiento: "ID MOVIMIENTO",
  stockAnterior: "STOCK ANTERIOR",
  stockResultante: "STOCK RESULTANTE",
  evidencia: "EVIDENCIA",
  estadoStock: "ESTADO STOCK",
  estadoPreservacion: "PRESERVACION",
  proximoCheck: "PROXIMO CHECK",
  detalle: "DETALLE",
  stock: "STOCK",
  stockInicial: "STOCK INICIAL",
  egreso: "EGRESO",
};

export const STATUS_ORDER = ['Atrasado', 'Próximo', 'En Plazo', 'Sin registro', 'Entregado', 'No aplica'];

export const STATUS_STYLES = {
  'Atrasado':     { bg: 'bg-rose-500/10 dark:bg-rose-500/10',     text: 'text-rose-600 dark:text-rose-400',    border: 'border-rose-200 dark:border-rose-500/20',    dot: 'bg-rose-500',    bar: '#f43f5e' },
  'Próximo':      { bg: 'bg-amber-500/10 dark:bg-amber-500/10',   text: 'text-amber-600 dark:text-amber-400',  border: 'border-amber-200 dark:border-amber-500/20',  dot: 'bg-amber-500',  bar: '#f59e0b' },
  'En Plazo':     { bg: 'bg-emerald-500/10 dark:bg-emerald-500/10', text: 'text-emerald-600 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-500/20', dot: 'bg-emerald-500', bar: '#10b981' },
  'Entregado':    { bg: 'bg-slate-500/10 dark:bg-slate-500/10',  text: 'text-slate-650 dark:text-slate-400',  border: 'border-slate-200 dark:border-slate-500/20',  dot: 'bg-slate-400',  bar: '#64748b' },
  'Sin registro': { bg: 'bg-sky-500/10 dark:bg-sky-500/10',     text: 'text-sky-600 dark:text-sky-400',    border: 'border-sky-200 dark:border-sky-500/20',    dot: 'bg-sky-450',    bar: '#0ea5e9' },
  'No aplica':    { bg: 'bg-slate-700/10 dark:bg-slate-700/10',   text: 'text-slate-600 dark:text-slate-400',  border: 'border-slate-300 dark:border-slate-700/20',  dot: 'bg-slate-500',  bar: '#475569' },
};

export const STOCK_STYLES = {
  'Sin stock':  { bg: 'bg-rose-500/10 dark:bg-rose-500/10',     text: 'text-rose-600 dark:text-rose-400',    border: 'border-rose-200 dark:border-rose-500/20',    dot: 'bg-rose-500' },
  'Crítico':    { bg: 'bg-amber-500/10 dark:bg-amber-500/10',   text: 'text-amber-600 dark:text-amber-400',  border: 'border-amber-200 dark:border-amber-500/20',  dot: 'bg-amber-500' },
  'Disponible': { bg: 'bg-emerald-500/10 dark:bg-emerald-500/10', text: 'text-emerald-600 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-500/20', dot: 'bg-emerald-500' },
};

export const FRECUENCIAS = [
  { nombre: 'SEMANAL', dias: 7 }, 
  { nombre: 'QUINCENAL', dias: 15 }, 
  { nombre: 'MENSUAL', dias: 30 },
  { nombre: 'BIMESTRAL', dias: 60 }, 
  { nombre: 'TRIMESTRAL', dias: 90 }, 
  { nombre: 'SEMESTRAL', dias: 180 },
  { nombre: 'ANUAL', dias: 365 }, 
  { nombre: 'NO APLICA', dias: 0 },
];

export const ACTIVIDADES_LGCIMR = [
  { codigo: 'L', nombre: 'Limpieza' }, 
  { codigo: 'G', nombre: 'Giro de ejes' },
  { codigo: 'C', nombre: 'Cambio de desecante' }, 
  { codigo: 'I', nombre: 'Inspección visual' },
  { codigo: 'M', nombre: 'Medición / Megado' }, 
  { codigo: 'R', nombre: 'Reposición de protección' },
];

export const DIAS_POR_VENCER = 7;

// Paleta del "bote de pintura" tipo Excel: resaltado manual de filas,
// puramente visual (nunca se guarda en la base). Cada color trae su
// versión para el grid de canvas (ItemsGrid, background plano) y su
// versión Tailwind para las tablas HTML (CentroPreservacionLista, modo
// tabla) — mismo set de colores en ambos renderers.
export const PAINT_PALETTE = [
  { key: 'yellow', label: 'Amarillo', swatch: '#facc15', canvasLight: '#fffbeb', canvasDark: 'rgba(120,53,15,0.28)', rowClass: 'bg-amber-50 dark:bg-amber-950/25' },
  { key: 'orange', label: 'Naranjo', swatch: '#fb923c', canvasLight: '#fff7ed', canvasDark: 'rgba(124,45,18,0.30)', rowClass: 'bg-orange-50 dark:bg-orange-950/25' },
  { key: 'red', label: 'Rojo', swatch: '#f87171', canvasLight: '#fef2f2', canvasDark: 'rgba(127,29,29,0.30)', rowClass: 'bg-rose-50 dark:bg-rose-950/25' },
  { key: 'pink', label: 'Rosado', swatch: '#f472b6', canvasLight: '#fdf2f8', canvasDark: 'rgba(131,24,67,0.30)', rowClass: 'bg-pink-50 dark:bg-pink-950/25' },
  { key: 'purple', label: 'Morado', swatch: '#a78bfa', canvasLight: '#f5f3ff', canvasDark: 'rgba(76,29,149,0.30)', rowClass: 'bg-violet-50 dark:bg-violet-950/25' },
  { key: 'blue', label: 'Azul', swatch: '#60a5fa', canvasLight: '#eff6ff', canvasDark: 'rgba(30,58,138,0.30)', rowClass: 'bg-blue-50 dark:bg-blue-950/25' },
  { key: 'teal', label: 'Verde azulado', swatch: '#2dd4bf', canvasLight: '#f0fdfa', canvasDark: 'rgba(19,78,74,0.30)', rowClass: 'bg-teal-50 dark:bg-teal-950/25' },
  { key: 'green', label: 'Verde', swatch: '#4ade80', canvasLight: '#f0fdf4', canvasDark: 'rgba(20,83,45,0.30)', rowClass: 'bg-emerald-50 dark:bg-emerald-950/25' },
];
