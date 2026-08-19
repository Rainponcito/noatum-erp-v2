import React, { useEffect, useState, useRef } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import { BottomNavBar } from '@/components/ui/bottom-nav-bar';
import PullToRefresh from '@/components/ui/PullToRefresh';

// Estilos del Toast global por tipo — único sistema de toasts de la app,
// invocado siempre vía showToast(mensaje, tipo). 'success' es el default.
const TOAST_STYLES = {
  success: { box: 'border-emerald-500 bg-emerald-50 dark:bg-slate-900 text-slate-900 dark:text-white', dot: 'bg-emerald-500', symbol: '✓' },
  info: { box: 'border-blue-500 bg-blue-50 dark:bg-blue-950/20 text-blue-900 dark:text-blue-250', dot: 'bg-blue-500', symbol: 'i' },
  warning: { box: 'border-amber-500 bg-amber-50 dark:bg-amber-955/20 text-amber-900 dark:text-amber-250', dot: 'bg-amber-500', symbol: '!' },
  error: { box: 'border-rose-500 bg-rose-50 dark:bg-rose-950/20 text-rose-900 dark:text-rose-250', dot: 'bg-rose-500', symbol: '×' },
};

const TOAST_DISMISS_PX = 60;

// Deslizar el toast (en cualquier dirección) lo descarta al instante,
// igual que un banner de notificación nativo — antes solo se podía
// cerrar tocando el botón "Cerrar".
function ToastBanner({ toast, onClose, styleBox, styleDot, styleSymbol }) {
  const [drag, setDrag] = useState({ x: 0, y: 0, dragging: false });
  const startRef = useRef(null);

  const handleTouchStart = (e) => {
    startRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    setDrag((d) => ({ ...d, dragging: true }));
  };
  const handleTouchMove = (e) => {
    if (!startRef.current) return;
    const dx = e.touches[0].clientX - startRef.current.x;
    const dy = e.touches[0].clientY - startRef.current.y;
    setDrag({ x: dx, y: dy, dragging: true });
  };
  const handleTouchEnd = () => {
    if (!startRef.current) return;
    startRef.current = null;
    const distance = Math.hypot(drag.x, drag.y);
    if (distance > TOAST_DISMISS_PX) {
      onClose?.();
    } else {
      setDrag({ x: 0, y: 0, dragging: false });
    }
  };

  const distance = Math.hypot(drag.x, drag.y);
  const opacity = drag.dragging ? Math.max(1 - distance / 160, 0.2) : 1;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform: `translate(${drag.x}px, ${drag.y}px)`,
        opacity,
        transition: drag.dragging ? 'none' : 'transform 200ms ease, opacity 200ms ease',
      }}
      className={`fixed top-4 left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:top-5 md:right-5 z-[9999] flex items-start gap-3 rounded-2xl border px-5 py-4 shadow-xl max-w-sm w-[90%] md:w-auto font-sans animate-fade-in touch-none ${styleBox}`}
    >
      <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white font-extrabold text-sm ${styleDot}`}>
        {styleSymbol}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold leading-snug break-words whitespace-pre-line">{toast.message}</p>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors cursor-pointer ml-2 py-1 px-2.5 rounded-xl bg-slate-200/50 dark:bg-slate-800 hover:bg-slate-305 select-none min-h-[30px]"
        >
          Cerrar
        </button>
      )}
    </div>
  );
}

export default function AppShell({
  children,
  theme,
  saving,
  online,
  showingCachedSnapshot,
  realtimeStatus,
  user,
  view,
  sidebarCollapsed,
  toggleSidebar,
  toggleTheme,
  handleLogout,
  onUpdateUser,
  handleBottomNavChange,
  activeNavKey,
  syncQueueLength,
  toast,
  onCloseToast,
  onPullRefresh,
  navBadges
}) {
  // Safari en iOS solo aplica :active a un elemento si hay un listener
  // de touchstart en algún ancestro — sin esto, ningún ":active:scale-*"
  // de la app respondería al tocar con el dedo (el feedback al tocar
  // botones/filas se sentiría "muerto" aunque el CSS esté bien puesto).
  // No-op a propósito: solo existe para desbloquear el pseudo-selector.
  useEffect(() => {
    const noop = () => {};
    document.documentElement.addEventListener('touchstart', noop, { passive: true });
    return () => document.documentElement.removeEventListener('touchstart', noop);
  }, []);

  // Torre de Control es una pantalla pensada para quedar colgada en un
  // monitor de la bodega, no para navegar — el Sidebar/Header/BottomNav
  // (y el margen/padding que le reservan al contenido) solo restarían
  // espacio útil en una pantalla que nadie va a tocar. "Sin chrome" acá
  // significa literal: nada de la app alrededor, todo el viewport para
  // el propio contenido de la vista.
  const isTorreControl = view === 'torre-control';

  // pb-24 en mobile deja espacio para el BottomNavBar fijo (ver
  // bottom-nav-bar.tsx) — en desktop antes era md:pb-0 porque no hay nav
  // bar, pero el botón/píldora del Asistente IA también es `fixed
  // right-6 bottom-6` (ver AIAssistantWidget.jsx) y con md:pb-0 quedaba
  // flotando ENCIMA del contenido real en vez de tener su propio
  // espacio reservado: en una lista larga (ej. Protocolos de
  // Preservación) los últimos ítems, con sus botones de acción pegados
  // al borde derecho, quedaban tapados por esa píldora fija al llegar
  // al final del scroll. Mismo criterio que mobile, ahora también en
  // desktop/tablet.
  return (
    <div className={`app-shell relative min-h-screen w-full overflow-x-hidden font-sans transition-colors duration-75 ${isTorreControl ? '' : 'pb-24'} ${
      theme === 'dark'
        ? 'theme-dark bg-slate-950 text-slate-100'
        : 'theme-light bg-slate-50 text-slate-900'
    }`}>
      {!isTorreControl && (
        <>
          <Sidebar
            view={view}
            onNavigate={handleBottomNavChange}
            collapsed={sidebarCollapsed}
            onToggle={toggleSidebar}
            user={user}
            theme={theme}
            onToggleTheme={toggleTheme}
            onLogout={handleLogout}
            onUpdateUser={onUpdateUser}
          />
          <Header
            saving={saving}
            online={online}
            realtimeStatus={realtimeStatus}
            user={user}
            onLogout={handleLogout}
            onUpdateUser={onUpdateUser}
            view={view}
            theme={theme}
            onToggleTheme={toggleTheme}
            sidebarCollapsed={sidebarCollapsed}
            onNavigate={handleBottomNavChange}
          />
        </>
      )}

      {isTorreControl ? (
        <main className="relative">{children}</main>
      ) : (
      <>
      {/* Transición de margen ultra-rápida. Padding lateral más chico en
          mobile (px-2.5) que en desktop (md:px-4) — en una pantalla
          angosta ese margen se sentía como espacio desperdiciado a los
          costados del contenido real. */}
      <main className={`relative px-2.5 py-6 md:px-4 transition-[margin] duration-75 ${
        sidebarCollapsed ? 'md:ml-[76px]' : 'md:ml-[248px]'
      }`}>
        <div className={`mx-auto w-full ${
          ['items','recepciones','despachos','stock','admin','movimientos','ejecuciones','guias-despacho','mapa-bodega','carga-descarga'].includes(view)
            ? 'max-w-none' 
            : 'max-w-7xl'
        }`}>
          {!online && (
            <div className="mb-4 flex items-center gap-3 rounded-lg border-2 border-red-500 bg-red-50 dark:border-red-600 dark:bg-red-950/30 px-5 py-3 text-sm text-red-900 dark:text-red-400 select-none animate-fade-in font-bold shadow-sm">
              <WifiOff size={18} className="text-red-600 dark:text-red-500 shrink-0" />
              <span>
                MODO OFFLINE: Conexión perdida. Los registros se guardarán localmente.
                {showingCachedSnapshot && ' Estás viendo la última información sincronizada, puede no ser la más reciente.'}
              </span>
            </div>
          )}

          {/* Tirar hacia abajo para recargar — solo tiene sentido con
              dedo/touch (mobile), en desktop simplemente no reacciona a
              nada porque no hay eventos touch. Desactivado sin conexión:
              no hay nada que refrescar y solo confundiría. */}
          <PullToRefresh onRefresh={onPullRefresh} disabled={!onPullRefresh || !online}>
            {/* key={view} fuerza que React trate cada pantalla como un
                elemento nuevo al cambiar de pestaña — así vuelve a correr
                la animación de entrada en vez de que la pantalla nueva
                aparezca de golpe encima de la vieja. */}
            <div key={view} className="animate-fadeIn">
              {children}
            </div>
          </PullToRefresh>
        </div>
      </main>

      {/* Notificación de Sincronización Estricta */}
      {syncQueueLength > 0 && (
        <div className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 z-50 flex items-center gap-3 rounded-lg border border-amber-400 bg-amber-50 dark:border-amber-600 dark:bg-slate-900 px-4 py-3 shadow-premium animate-fade-in max-w-sm">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-amber-500 text-white">
            <RefreshCw size={16} className={online ? "animate-spin" : ""} />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">Sincronización Pendiente</p>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono mt-0.5">
              {syncQueueLength} transacciones en cola.
            </p>
          </div>
        </div>
      )}

      {user && (
        <BottomNavBar
          stickyBottom
          className="md:hidden border-t border-slate-200 dark:border-slate-800"
          activeKey={activeNavKey}
          userRole={user.role}
          onChange={handleBottomNavChange}
          badges={navBadges}
        />
      )}
      </>
      )}

      {toast && (
        <ToastBanner
          toast={toast}
          onClose={onCloseToast}
          styleBox={TOAST_STYLES[toast.type]?.box || TOAST_STYLES.success.box}
          styleDot={TOAST_STYLES[toast.type]?.dot || TOAST_STYLES.success.dot}
          styleSymbol={TOAST_STYLES[toast.type]?.symbol || TOAST_STYLES.success.symbol}
        />
      )}
    </div>
  );
}