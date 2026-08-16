// Contenido del tutorial de bienvenida (ver components/ui/TourGuide.jsx).
// Un paso por sección principal de la app, en el mismo orden en que
// aparecen en el menú — la idea es que cubra TODA la app pero cada paso
// sea una sola idea corta, tipo tutorial de consola (PS5/Xbox): un tip,
// una imagen resaltada, seguís. `view` es la misma clave que usa
// app/page.js (setView) — si no coincide con la vista actual, el motor
// navega solo antes de mostrar el paso. `target` es el valor de un
// atributo data-tour="..." puesto a mano en el elemento que se resalta;
// `null` = paso sin resaltado (bienvenida/cierre), centrado en pantalla.
// Pasos con `view` se filtran por canAccessModule(role, view) antes de
// arrancar — a nadie se lo pasea por una sección que su rol no puede ver.
export const TOUR_STEPS = [
  {
    id: 'welcome',
    view: null,
    target: null,
    icon: 'Sparkles',
    title: '¡Bienvenido a Noatum ERP!',
    body: 'Un recorrido rápido por toda la app — menos de un minuto. Podés saltarlo cuando quieras con el botón de abajo.',
  },
  {
    id: 'dashboard',
    view: 'dashboard',
    target: 'dashboard-header',
    icon: 'LayoutDashboard',
    title: 'Inicio',
    body: 'Acá aterrizás siempre: un resumen general de todo lo que pasa en la bodega, de un vistazo.',
  },
  {
    id: 'materiales',
    view: 'items',
    target: 'materiales-buscar',
    icon: 'Warehouse',
    title: 'Materiales y Stock',
    body: 'Buscá cualquier material por código, guía, descripción, TAG o proveedor. (Esta misma pantalla es "Stock" en el menú — es la misma info.)',
  },
  {
    id: 'recepciones',
    view: 'recepciones',
    target: 'movimiento-toolbar',
    icon: 'PackagePlus',
    title: 'Recepciones',
    body: 'Acá registrás todo lo que entra a la bodega. En pantalla grande tenés los botones arriba; en el celular, mantené presionado el ícono de esta sección en el menú de abajo.',
  },
  {
    id: 'despachos',
    view: 'despachos',
    target: 'movimiento-toolbar',
    icon: 'PackageMinus',
    title: 'Despachos',
    body: 'Lo mismo que Recepciones, pero para lo que SALE de la bodega.',
  },
  {
    id: 'guias',
    view: 'guias-despacho',
    target: 'guias-toolbar',
    icon: 'ClipboardCheck',
    title: 'Guías a chequear',
    body: 'Subí una guía de despacho y cualquiera la puede tomar para chequearla contra lo físico, paso a paso.',
  },
  {
    id: 'carga-descarga',
    view: 'carga-descarga',
    target: 'page-header',
    icon: 'Truck',
    title: 'Carga/Descarga de camión',
    body: 'Registrá cuando un camión entra o sale de la bodega, con foto y todo.',
  },
  {
    id: 'mapa',
    view: 'mapa-bodega',
    target: 'page-header',
    icon: 'MapPin',
    title: 'Mapa de bodega',
    body: 'La ubicación real de cada zona de la bodega, de un vistazo.',
  },
  {
    id: 'preservacion',
    view: 'ejecuciones',
    target: 'preservacion-header',
    icon: 'ShieldCheck',
    title: 'Centro de Preservación',
    body: 'Clasificá materiales, registrá chequeos y llevá el protocolo de preservación al día.',
  },
  {
    id: 'movimientos',
    view: 'movimientos',
    target: 'paint-bucket',
    icon: 'History',
    title: 'Historial',
    body: 'Todo movimiento queda acá, para siempre. Usá el bote de pintura para resaltar filas — se ve igual en todos los dispositivos, al instante.',
  },
  {
    id: 'ranking',
    view: 'ranking',
    target: 'page-header',
    icon: 'Trophy',
    title: 'Avance por turno',
    body: 'Cómo va cada turno comparado con los demás.',
  },
  {
    id: 'historial-actividad',
    view: 'historial-actividad',
    target: 'page-header',
    icon: 'Activity',
    title: 'Historial de actividad',
    body: 'Quién hizo qué y cuándo, en toda la app.',
  },
  {
    id: 'auditoria',
    view: 'auditoria',
    target: 'page-header',
    icon: 'ListChecks',
    title: 'Auditoría',
    body: 'El registro completo de cambios importantes, para cuando haya que revisar algo puntual.',
  },
  {
    id: 'admin',
    view: 'admin',
    target: 'soporte-header',
    icon: 'KeyRound',
    title: 'Soporte',
    body: 'Reglas del sistema, catálogos, usuarios y accesos temporales — todo lo administrativo vive acá.',
  },
  {
    id: 'perfil',
    view: 'perfil',
    target: 'perfil-header',
    icon: 'User',
    title: 'Tu perfil',
    body: 'Tu cuenta, tema, tamaño de letra y sesiones activas. Si en algún momento querés repetir este tutorial, el botón está acá abajo.',
  },
  {
    id: 'closing',
    view: null,
    target: null,
    icon: 'PartyPopper',
    title: '¡Listo, ya sabés lo básico!',
    body: 'Explorá tranquilo — nada se rompe por tocar de más. Cualquier duda, el asistente de IA (el ícono flotante) también te puede ayudar.',
  },
];
