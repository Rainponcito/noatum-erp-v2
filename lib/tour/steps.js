// Contenido del tutorial de bienvenida (ver components/ui/TourGuide.jsx).
// Un paso por sección principal de la app, en el mismo orden en que
// aparecen en el menú — la idea es que cubra TODA la app pero cada paso
// sea una sola idea corta, tipo tutorial de consola (PS5/Xbox): un tip,
// una imagen resaltada, sigues. `view` es la misma clave que usa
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
    body: 'Un recorrido por toda la app, sección por sección — en cada pantalla te muestro qué es y qué puedes hacer ahí, funciona igual en celular, tablet o PC. Se saltea cuando quieras con el botón de abajo, y lo puedes volver a ver las veces que necesites desde tu Perfil.',
  },
  {
    id: 'dashboard',
    view: 'dashboard',
    target: 'dashboard-header',
    icon: 'LayoutDashboard',
    title: 'Inicio',
    body: 'Aquí aterrizas siempre: un resumen general de todo lo que pasa en la bodega, de un vistazo — stock crítico, próximos vencimientos de preservación y accesos rápidos a cada sección.',
  },
  {
    id: 'materiales',
    view: 'items',
    target: 'materiales-buscar',
    icon: 'Warehouse',
    title: 'Materiales y Stock',
    body: 'Busca cualquier material por código, guía, descripción, TAG o proveedor (esta misma pantalla es "Stock" en el menú — es la misma info). Toca un material para abrir su ficha completa: ahí puedes editar su stock, cuánto llegó y cuánto se despachó, adjuntarle fotos y más — funciona igual tocando con el dedo en el celular que haciendo clic en la PC.',
  },
  {
    id: 'recepciones',
    view: 'recepciones',
    target: 'movimiento-toolbar',
    icon: 'PackagePlus',
    title: 'Recepciones',
    body: 'Aquí registras todo lo que entra a la bodega. En pantalla grande tienes los botones arriba; en el celular, mantén presionado el ícono de esta sección en el menú de abajo. Si una cantidad se cargó mal, se corrige después sin perder el historial — ni aquí ni desde la ficha del material.',
  },
  {
    id: 'despachos',
    view: 'despachos',
    target: 'movimiento-toolbar',
    icon: 'PackageMinus',
    title: 'Despachos',
    body: 'Lo mismo que Recepciones, pero para lo que SALE de la bodega. Mismo criterio para corregir una cantidad despachada por error.',
  },
  {
    id: 'guias',
    view: 'guias-despacho',
    target: 'guias-toolbar',
    icon: 'ClipboardCheck',
    title: 'Guías a chequear',
    body: 'Sube una guía de despacho y cualquiera la puede tomar para chequearla contra lo físico, paso a paso, con evidencia fotográfica incluida.',
  },
  {
    id: 'carga-descarga',
    view: 'carga-descarga',
    target: 'page-header',
    icon: 'Truck',
    title: 'Carga/Descarga de camión',
    body: 'Registra cuando un camión entra o sale de la bodega, con foto y todo.',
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
    body: 'Clasifica materiales (requiere preservación, no requiere, o control de inventario), registra chequeos periódicos y lleva el protocolo al día, con evidencia y firmas digitales.',
  },
  {
    id: 'movimientos',
    view: 'movimientos',
    target: 'paint-bucket',
    icon: 'History',
    title: 'Historial',
    body: 'Todo movimiento queda aquí, para siempre — fecha, cantidad y guía se pueden corregir directo en la tabla si algo se cargó mal. Usa el bote de pintura para resaltar filas: se ve igual en todos los dispositivos, al instante, ni bien lo pintas.',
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
    body: 'Reglas del sistema, catálogos y usuarios. Aquí también apruebas (o rechazas) los pedidos de acceso temporal de Soporte que te manden, eligiendo por cuánto tiempo — y puedes otorgarlo directo sin que nadie te lo pida.',
  },
  {
    id: 'perfil',
    view: 'perfil',
    target: 'perfil-header',
    icon: 'User',
    title: 'Tu perfil',
    body: 'Tu cuenta, tema, tamaño de letra y sesiones activas. Si en algún momento necesitas el acceso total de Soporte por un rato, lo pides desde aquí. Y si quieres repetir este tutorial completo, o solo refrescar la memoria, el botón "Ver tutorial de nuevo" está siempre aquí abajo.',
  },
  {
    id: 'closing',
    view: null,
    target: null,
    icon: 'PartyPopper',
    title: '¡Listo, ya sabes lo básico!',
    body: 'Explora tranquilo — nada se rompe por tocar de más, y todo lo importante (fecha, cantidad, stock) se puede corregir después si algo sale mal. Cualquier duda, el asistente de IA (el ícono flotante) también te puede ayudar.',
  },
];
