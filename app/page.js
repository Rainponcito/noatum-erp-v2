"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import LoadingScreen from '@/components/ui/LoadingScreen';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { NoatumSplineLogin } from '@/components/auth/noatum-spline-login';
import HeadersConfigModal from '@/components/ui/HeadersConfigModal';
import RecepcionFormModal from '@/components/business/RecepcionFormModal';
import NuevaRecepcionModal from '@/components/business/NuevaRecepcionModal';
import DespachoFormModal from '@/components/business/DespachoFormModal';
import ImportarDespachosModal from '@/components/business/ImportarDespachosModal';
import ImportarRecepcionesLoteModal from '@/components/business/ImportarRecepcionesLoteModal';
import RecepcionAssistantModal from '@/components/business/recepciones/RecepcionAssistantModal';
import AppShell from '@/components/layout/AppShell';
import AppContent from '@/components/layout/AppContent';
import AIAssistantWidget from '@/components/ui/AIAssistantWidget';
import TempGrantWatcher from '@/components/ui/TempGrantWatcher';
import TourGuide from '@/components/ui/TourGuide';
import { AIAssistantProvider } from '@/components/ui/AIAssistantContext';
import { QuickActionProvider } from '@/components/ui/QuickActionContext';
import { OfflineProvider } from '@/lib/context/OfflineContext';
import { PresenceProvider, usePresenceContext } from '@/lib/context/PresenceContext';
import { LiveLocationProvider } from '@/lib/context/LiveLocationContext';
import { LayoutConfigProvider } from '@/lib/context/LayoutConfigContext';
import AlertModal from '@/components/ui/AlertModal';
import Button from '@/components/ui/Button';

import { useAuth } from '@/lib/hooks/useAuth';
import { useAppData } from '@/lib/hooks/useAppData';
import { useOfflineSync } from '@/lib/hooks/useOfflineSync';
import { useMateriales } from '@/lib/hooks/useMateriales';
import { useMovimientos } from '@/lib/hooks/useMovimientos';
import { usePreservacion } from '@/lib/hooks/usePreservacion';
import { useRealtimeSync } from '@/lib/hooks/useRealtimeSync';

import { catalogosService } from '@/lib/services/catalogosService';
import { excelService } from '@/lib/services/excelService';
import { todayISO, enrichMovimientosConStock, computeItemStatus } from '@/lib/helpers';
import { canAccessModule, getDefaultViewForRole, hasAdminAccess, ROLES } from '@/lib/permissions';
import MantenimientoScreen from '@/components/ui/MantenimientoScreen';

// Reporta la vista actual al canal de Presence compartido, para que el
// indicador de "conectados" del Header pueda mostrar en qué pantalla
// está cada quien (ej. "Rodrigo — en Recepciones"). Componente aparte
// (en vez de un efecto suelto en App) porque necesita estar DENTRO de
// PresenceProvider para leer su propio contexto — el componente que lo
// monta no puede consumir el Provider que él mismo renderiza.
function ViewPresenceSync({ view }) {
  const { updatePresence } = usePresenceContext();
  useEffect(() => {
    updatePresence({ view });
  }, [view, updatePresence]);
  return null;
}

export default function App() {
  const { user, login, logout, updateUser } = useAuth();
  
  const {
    items, setItems,
    ejecuciones, setEjecuciones,
    movimientos, setMovimientos,
    catalogos,
    loading,
    saving, setSaving,
    online,
    syncQueue, setSyncQueue,
    customHeaders, setCustomHeaders,
    setStorageWarning,
    validaciones,
    loadError,
    showingCachedSnapshot,
    refreshData
  } = useAppData();

  // Sincronizacion global en tiempo real via Supabase Realtime; ver
  // lib/hooks/useRealtimeSync.js. Solo se conecta con sesion iniciada y el
  // estado se muestra en el semaforo del Header.
  //
  // `activitySignal` es un contador que sube con cada cambio real
  // relevante (recepción, despacho, chequeo, carga/descarga, etc.) —
  // vistas que calculan su propio resumen aparte de items/movimientos
  // (hoy: RankingView, "Avance por Turno") lo usan para refrescarse al
  // toque en vez de depender solo de su propio poll cada tanto.
  const [activitySignal, setActivitySignal] = useState(0);
  const bumpActivitySignal = useCallback(() => setActivitySignal((s) => s + 1), []);
  const realtimeStatus = useRealtimeSync({ enabled: !!user, setItems, setMovimientos, refreshData, onActivityChange: bumpActivitySignal });

  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // Modo mantenimiento (ver supabase/migrations/2026_modo_mantenimiento.sql):
  // se consulta el estado público al cargar y cada un minuto — si Soporte lo
  // prende mientras alguien está adentro, a lo más en un minuto le aparece
  // la pantalla de mantenimiento (el backend ya le venía rechazando todo
  // desde antes vía requireRole, esto es solo la cara visible). Soporte
  // nunca ve la pantalla; `accesoSoporte` deja llegar al login desde la
  // pantalla de mantenimiento para poder entrar a apagarlo.
  const [mantenimiento, setMantenimiento] = useState(null);
  const [accesoSoporte, setAccesoSoporte] = useState(false);
  useEffect(() => {
    let cancelado = false;
    const consultar = async () => {
      try {
        // Con timeout: en 2G/3G "con señal pero lenta" un fetch sin límite
        // no rechaza rápido, se queda esperando — y como esta consulta
        // gatea la pantalla de carga (ver el comentario del catch de
        // abajo), sin esto la demora de la red se sentía como que la app
        // "no abre", aunque técnicamente sí hubiera conexión.
        const res = await fetchWithTimeout('/api/status/mantenimiento', {}, 6000);
        if (!res.ok) throw new Error('status no ok');
        const data = await res.json();
        if (!cancelado) setMantenimiento(data);
      } catch {
        // Sin red o error: se mantiene el último estado conocido — pero la
        // PRIMERA consulta siempre debe resolver a algo, porque mientras
        // `mantenimiento` sea null el render de abajo aguanta la pantalla
        // de carga (para no mostrar el login un instante antes de saber si
        // hay mantenimiento). Sin esto, un fallo en esa primera consulta
        // dejaba la app pegada cargando para siempre.
        if (!cancelado) setMantenimiento((prev) => prev || { activo: false, mensaje: null });
      }
    };
    consultar();
    const timer = setInterval(consultar, 60_000);
    return () => { cancelado = true; clearInterval(timer); };
  }, []);
  const esSoporte = user?.role === ROLES.SOPORTE || user?.baseRole === ROLES.SOPORTE;

  const { handleOfflineSave, cancelQueuedTask } = useOfflineSync({
    items, setItems,
    movimientos, setMovimientos,
    ejecuciones, setEjecuciones,
    syncQueue, setSyncQueue,
    online,
    setSaving,
    refreshData,
    showToast
  });

  const { editItem, paintItems, deleteItem, deleteItemsBulk, deletingId, blockedDelete, clearBlockedDelete } = useMateriales({
    setItems,
    setMovimientos,
    setEjecuciones,
    setSaving,
    setStorageWarning,
    showToast,
    handleOfflineSave
  });

  const { addRecepcion, addDespacho, editMovimiento, paintMovimientos, deleteMovimiento, ajustarStock } = useMovimientos({
    setMovimientos,
    setSaving,
    refreshData,
    handleOfflineSave,
    showToast,
    items,
    setItems
  });

  const { addEjecucion, linkEjecucion } = usePreservacion({
    setSaving,
    refreshData,
    handleOfflineSave,
    showToast,
    setStorageWarning,
    items,
    setEjecuciones
  });

  const addCatalogo = useCallback(async (categoria, valor, codigo) => {
    setSaving(true);
    try {
      await catalogosService.add(categoria, valor, codigo);
      await refreshData();
    } catch (err) {
      setStorageWarning(true);
    } finally {
      setSaving(false);
    }
  }, [refreshData, setSaving, setStorageWarning]);

  const deleteCatalogo = useCallback(async (categoria, valor) => {
    setSaving(true);
    try {
      await catalogosService.delete(categoria, valor);
      await refreshData();
    } catch (err) {
      setStorageWarning(true);
    } finally {
      setSaving(false);
    }
  }, [refreshData, setSaving, setStorageWarning]);

  const [view, setView] = useState('dashboard');
  const [prefillItemId, setPrefillItemId] = useState(null);

  // Cada rol entra a una vista distinta apenas hay sesión (login o
  // restaurada desde el almacenamiento local): Preservación y Calidad
  // entran directo al Centro de Preservación, el resto al Dashboard. Se
  // aplica una sola vez por sesión iniciada — no se dispara de nuevo si
  // solo cambia el perfil del usuario, y se rearma si cierra sesión.
  const hasSetInitialView = useRef(false);
  useEffect(() => {
    if (user) {
      if (!hasSetInitialView.current) {
        hasSetInitialView.current = true;
        setView(getDefaultViewForRole(user.role));
        // Los GET de datos exigen sesión válida en el backend: la carga
        // que useAppData disparó al montar (antes del login) volvió 401,
        // así que recién acá — con la cookie de sesión ya puesta — se
        // cargan los datos de verdad.
        refreshData();
      }
    } else {
      hasSetInitialView.current = false;
    }
  }, [user, refreshData]);

  // Tutorial de bienvenida (TourGuide.jsx): arranca solo una vez, la
  // primera vez que el perfil real del servidor confirma que esta cuenta
  // todavía no lo vio (tourCompletado === false explícito, nunca
  // undefined — eso es dato viejo cacheado en localStorage antes de que
  // useAuth.js termine de sincronizar con el servidor). Se rearma al
  // cerrar sesión, igual que hasSetInitialView, para que otra cuenta en
  // el mismo dispositivo compartido pueda ver el suyo.
  //
  // Las dependencias son valores primitivos (tourCompletado + si hay
  // usuario), NUNCA el objeto `user` completo: useAuth.js llama
  // setUser(objetoNuevo) en cada sondeo (cada 5s) y también dos veces
  // seguidas al iniciar sesión (localStorage, después el servidor) —
  // cada uno de esos es una referencia distinta aunque el contenido sea
  // igual. Con `user` entero como dependencia, ese cambio de referencia
  // disparaba de nuevo este efecto DENTRO de la ventana de 900ms, y la
  // limpieza del efecto anterior (clearTimeout) cancelaba el timer antes
  // de que llegara a activar el tutorial — quedaba armado pero nunca
  // arrancaba solo.
  const [tourActive, setTourActive] = useState(false);
  // El paso actual también vive acá, controlado, y NO como estado propio
  // de TourGuide.jsx: ese componente cuelga de varios providers
  // (AIAssistantProvider, QuickActionProvider) que se remontan solos al
  // cambiar `view` — con el paso como estado local, cada vez que un paso
  // del tutorial navegaba a otra sección, TourGuide se remontaba y el
  // progreso volvía a cero (se sentía como "aprieto Siguiente y no pasa
  // nada"). Este componente (app/page.js) nunca se remonta, así que acá
  // el número de paso sí sobrevive.
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const hasTriggeredTour = useRef(false);
  useEffect(() => {
    if (!user) { hasTriggeredTour.current = false; return; }
    if (hasTriggeredTour.current || user.tourCompletado !== false) return;
    hasTriggeredTour.current = true;
    const timer = setTimeout(() => setTourActive(true), 900);
    return () => clearTimeout(timer);
  }, [!!user, user?.tourCompletado]);
  const handleStartTour = useCallback(() => { setTourStepIndex(0); setTourActive(true); }, []);
  const handleFinishTour = useCallback(() => {
    setTourActive(false);
    fetch('/api/auth/tour', { method: 'POST' }).catch(() => {});
  }, []);
  
  const handleUpdateUser = useCallback((updatedUser) => {
    updateUser(updatedUser);
  }, [updateUser]);
  const [headersModalOpen, setHeadersModalOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState('dark');
  const [recepcionFormOpen, setRecepcionFormOpen] = useState(false);
  const [nuevaRecepcionOpen, setNuevaRecepcionOpen] = useState(false);
  const [recepcionAssistantOpen, setRecepcionAssistantOpen] = useState(false);
  const [recepcionInitialData, setRecepcionInitialData] = useState(null);
  const [despachoFormOpen, setDespachoFormOpen] = useState(false);
  const [importarDespachosOpen, setImportarDespachosOpen] = useState(false);
  const [importarRecepcionesLoteOpen, setImportarRecepcionesLoteOpen] = useState(false);
  const [forceDeleteChecked, setForceDeleteChecked] = useState(false);
  const [forceDeleting, setForceDeleting] = useState(false);

  // Sin memoizar a propósito: con dependencias vacías quedaba calculado
  // UNA sola vez al abrir la app y nunca se volvía a recalcular — una
  // tablet de bodega que queda abierta de un turno a otro seguía
  // fechando movimientos con el día en que se cargó la página, aunque ya
  // hubiese cruzado la medianoche real. Es una cuenta trivial, no hace
  // falta memoizarla.
  const today = todayISO();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedTheme = localStorage.getItem('noatum_theme');
      if (storedTheme === 'light' || storedTheme === 'dark') {
        setTheme(storedTheme);
      }
      const storedSidebar = localStorage.getItem('noatum_sidebar_collapsed');
      if (storedSidebar) {
        setSidebarCollapsed(storedSidebar === 'true');
      }
    }
  }, []);

  const toggleTheme = useCallback(() => {
    // Apaga todas las transiciones justo antes de cambiar el tema, para
    // que el cambio de color/fondo/borde sea instantáneo en vez de
    // animarse de a un elemento por vez (con cientos de nodos en pantalla
    // eso se sentía trabado). Se restaura dos frames después, así que
    // los hover normales de botones y tarjetas siguen intactos siempre —
    // solo el instante del cambio de tema queda sin animación.
    document.documentElement.classList.add('no-theme-transition');
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      localStorage.setItem('noatum_theme', next);
      // Mismo patrón que noatum_density_changed: componentes que no
      // reciben `theme` como prop (para no forzar su re-render, ver
      // AppContent.jsx) pero sí necesitan el valor real en JS —como la
      // grilla de Materiales, que pinta su propio canvas— lo leen de
      // localStorage y escuchan este evento en vez de recibirlo por props.
      window.dispatchEvent(new Event('noatum_theme_changed'));
      return next;
    });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.remove('no-theme-transition');
      });
    });
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((current) => {
      const next = !current;
      localStorage.setItem('noatum_sidebar_collapsed', String(next));
      return next;
    });
  }, []);

  const handleBottomNavChange = useCallback((key) => {
    if (key === 'profile') {
      setView('perfil');
      return;
    }
    if (!canAccessModule(user?.role, key)) {
      showToast('Acceso restringido: tu rol no tiene permiso para ver esta sección.', 'warning');
      return;
    }
    setView(key);
  }, [user, showToast]);

  const handleQuickCheck = useCallback((itemId) => { 
    setView('ejecuciones'); 
    setPrefillItemId(itemId); 
  }, []);

  const clearPrefill = useCallback(() => setPrefillItemId(null), []);

  const handleOpenRecepcionForm = useCallback(() => setRecepcionFormOpen(true), []);
  const handleCloseRecepcionForm = useCallback(() => setRecepcionFormOpen(false), []);
  const handleOpenNuevaRecepcion = useCallback(() => { setRecepcionInitialData(null); setNuevaRecepcionOpen(true); }, []);
  const handleCloseNuevaRecepcion = useCallback(() => setNuevaRecepcionOpen(false), []);
  const handleOpenRecepcionAssistant = useCallback(() => setRecepcionAssistantOpen(true), []);
  const handleCloseRecepcionAssistant = useCallback(() => setRecepcionAssistantOpen(false), []);
  const handleUseAssistantDraft = useCallback((draft) => {
    setRecepcionAssistantOpen(false);
    setRecepcionInitialData(draft);
    setNuevaRecepcionOpen(true);
  }, []);
  // Mismo mecanismo que el borrador del asistente de IA: el Excel se
  // parsea del lado del cliente (ver lib/excel/recepcionesExcel.js) y
  // solo entrega líneas pre-cargadas — el usuario revisa/completa acá
  // antes de guardar, con el mismo RPC crear_recepcion de siempre.
  const handleImportRecepcionExcel = useCallback((draft) => {
    setRecepcionInitialData(draft);
    setNuevaRecepcionOpen(true);
  }, []);
  const handleNuevaRecepcionCreada = useCallback(async () => {
    setNuevaRecepcionOpen(false);
    setRecepcionInitialData(null);
    await refreshData();
  }, [refreshData]);
  const handleOpenDespachoForm = useCallback(() => setDespachoFormOpen(true), []);
  const handleCloseDespachoForm = useCallback(() => setDespachoFormOpen(false), []);
  const handleOpenImportarDespachos = useCallback(() => setImportarDespachosOpen(true), []);
  const handleCloseImportarDespachos = useCallback(() => setImportarDespachosOpen(false), []);
  const handleOpenImportarRecepcionesLote = useCallback(() => setImportarRecepcionesLoteOpen(true), []);
  const handleCloseImportarRecepcionesLote = useCallback(() => setImportarRecepcionesLoteOpen(false), []);

  const handleOpenHeadersConfig = useCallback(() => setHeadersModalOpen(true), []);
  const handleCloseHeadersModal = useCallback(() => setHeadersModalOpen(false), []);
  const handleSaveHeaders = useCallback((updated) => {
    setCustomHeaders(updated);
    localStorage.setItem('noatum_custom_headers', JSON.stringify(updated));
  }, [setCustomHeaders]);

  const execsByItem = useMemo(() => {
    const map = {};
    for (const e of ejecuciones) { 
      if (!e.itemId) continue; 
      (map[e.itemId] = map[e.itemId] || []).push(e); 
    }
    return map;
  }, [ejecuciones]);

  const statuses = useMemo(() => items.map((item) => ({
    item, ...computeItemStatus(item, execsByItem[item.id] || [], today),
  })), [items, execsByItem, today]);

  const stockTransitions = useMemo(() => enrichMovimientosConStock(movimientos), [movimientos]);

  // Badge numérico sobre el ícono de la barra inferior — mismo patrón que
  // el contador de no leídos de Mail. Solo cubre lo que ya está calculado
  // acá arriba (vencidos de preservación); otros contadores candidatos
  // (ej. guías pendientes) viven en el estado propio de su vista y no acá.
  const navBadges = useMemo(() => {
    const vencidos = statuses.filter((s) => s.estado === 'Atrasado').length;
    return vencidos > 0 ? { ejecuciones: vencidos } : {};
  }, [statuses]);

  if (loading) {
    return <LoadingScreen />;
  }

  // Hasta no saber si hay mantenimiento no se muestra nada más — sin esta
  // espera, el login (o la app) aparecía un instante y recién después lo
  // tapaba la pantalla de mantenimiento. Soporte no espera: a él nunca lo
  // bloquea el mantenimiento. La primera consulta siempre resuelve (ver
  // el catch de `consultar` más arriba), así que esto no puede quedarse
  // pegado.
  if (mantenimiento === null && !esSoporte) {
    return <LoadingScreen />;
  }

  // Con mantenimiento prendido, cualquiera que no sea Soporte ve esta
  // pantalla y nada más — con sesión iniciada o sin ella. La única salida
  // es el botón "Acceso Soporte" (solo sin sesión), que muestra el login
  // normal: si entra alguien que no es Soporte, el propio login lo rechaza
  // (app/api/auth/login/route.js) y esta pantalla vuelve a aparecer.
  if (mantenimiento?.activo && !esSoporte && !(!user && accesoSoporte)) {
    return (
      <MantenimientoScreen
        mensaje={mantenimiento.mensaje}
        onReintentar={() => window.location.reload()}
        onAccesoSoporte={!user ? () => setAccesoSoporte(true) : undefined}
        onLogout={user ? logout : undefined}
      />
    );
  }

  if (!user) {
    return (
      <NoatumSplineLogin
        onLogin={login}
        theme={theme}
        toggleTheme={toggleTheme}
      />
    );
  }

  return (
    <OfflineProvider online={online} syncQueue={syncQueue} handleOfflineSave={handleOfflineSave} cancelQueuedTask={cancelQueuedTask}>
    <PresenceProvider enabled={!!user && online} user={user}>
    <ViewPresenceSync view={view} />
    <LiveLocationProvider enabled={!!user && online} user={user}>
    <LayoutConfigProvider user={user}>
    <AIAssistantProvider view={view}>
    <QuickActionProvider>
    <AppShell
      theme={theme}
      saving={saving}
      online={online}
      showingCachedSnapshot={showingCachedSnapshot}
      realtimeStatus={realtimeStatus}
      user={user}
      view={view}
      sidebarCollapsed={sidebarCollapsed}
      toggleSidebar={toggleSidebar}
      toggleTheme={toggleTheme}
      onUpdateUser={handleUpdateUser}
      handleLogout={logout}
      handleBottomNavChange={handleBottomNavChange}
      activeNavKey={view}
      syncQueueLength={syncQueue.length}
      toast={toast}
      onCloseToast={() => setToast(null)}
      onPullRefresh={refreshData}
      navBadges={navBadges}
    >
      <AppContent
        view={view}
        statuses={statuses}
        movimientos={movimientos}
        ejecuciones={ejecuciones}
        catalogos={catalogos}
        user={user}
        onLogout={logout}
        customHeaders={customHeaders}
        validaciones={validaciones}
        stockTransitions={stockTransitions}
        prefillItemId={prefillItemId}
        online={online}
        syncQueueLength={syncQueue.length}
        loadError={loadError}
        editItem={editItem}
        paintItems={paintItems}
        deleteItem={deleteItem}
        deleteItemsBulk={deleteItemsBulk}
        deletingId={deletingId}
        addCatalogo={addCatalogo}
        deleteCatalogo={deleteCatalogo}
        handleOpenHeadersConfig={handleOpenHeadersConfig}
        exportToExcel={excelService.export}
        handleOpenRecepcionForm={handleOpenRecepcionForm}
        handleOpenNuevaRecepcion={handleOpenNuevaRecepcion}
        handleOpenRecepcionAssistant={handleOpenRecepcionAssistant}
        onImportRecepcionExcel={handleImportRecepcionExcel}
        handleOpenImportarRecepcionesLote={handleOpenImportarRecepcionesLote}
        handleOpenDespachoForm={handleOpenDespachoForm}
        handleOpenImportarDespachos={handleOpenImportarDespachos}
        editMovimiento={editMovimiento}
        paintMovimientos={paintMovimientos}
        deleteMovimiento={deleteMovimiento}
        ajustarStock={ajustarStock}
        addEjecucion={addEjecucion}
        linkEjecucion={linkEjecucion}
        clearPrefill={clearPrefill}
        handleQuickCheck={handleQuickCheck}
        handleBottomNavChange={handleBottomNavChange}
        onUpdateUser={handleUpdateUser}
        showToast={showToast}
        refreshData={refreshData}
        activitySignal={activitySignal}
        onStartTour={handleStartTour}
      />

      <AlertModal
        open={!!blockedDelete}
        tone="warning"
        title="No se puede eliminar el material"
        message={blockedDelete?.message}
        closeLabel="Entendido"
        onClose={() => { clearBlockedDelete(); setForceDeleteChecked(false); }}
      >
        {hasAdminAccess(user?.role) && blockedDelete && (
          <div className="rounded-xl border-2 border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/20 p-3.5 space-y-3">
            <p className="text-xs font-bold text-rose-800 dark:text-rose-300">
              Zona de riesgo (solo Admin): puedes eliminar este material igual, junto con su(s)
              protocolo(s) de preservación asociados (evidencias, firmas y PDFs incluidos).
              Esto no se puede deshacer.
            </p>
            <label className="flex items-start gap-2 text-xs font-semibold text-rose-900 dark:text-rose-200 cursor-pointer">
              <input
                type="checkbox"
                checked={forceDeleteChecked}
                onChange={(e) => setForceDeleteChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-rose-400 text-rose-600 focus:ring-0 cursor-pointer"
              />
              <span>Entiendo que se borrará permanentemente el historial de preservación de este material.</span>
            </label>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={!forceDeleteChecked || forceDeleting}
                loading={forceDeleting}
                onClick={async () => {
                  setForceDeleting(true);
                  const ok = await deleteItem(blockedDelete.itemId, { force: true });
                  setForceDeleting(false);
                  if (ok) {
                    clearBlockedDelete();
                    setForceDeleteChecked(false);
                  }
                }}
              >
                Eliminar de todas formas
              </Button>
            </div>
          </div>
        )}
      </AlertModal>

      {recepcionFormOpen && (
        <RecepcionFormModal
          open={recepcionFormOpen}
          onClose={handleCloseRecepcionForm}
          onSave={addRecepcion}
          items={items}
          catalogos={catalogos}
          onAddCatalogo={addCatalogo}
          today={today}
          showToast={showToast}
        />
      )}

      {nuevaRecepcionOpen && (
        <NuevaRecepcionModal
          open={nuevaRecepcionOpen}
          onClose={handleCloseNuevaRecepcion}
          onCreated={handleNuevaRecepcionCreada}
          catalogos={catalogos}
          onAddCatalogo={addCatalogo}
          today={today}
          showToast={showToast}
          initialData={recepcionInitialData}
          user={user}
        />
      )}

      {recepcionAssistantOpen && (
        <RecepcionAssistantModal
          open={recepcionAssistantOpen}
          onClose={handleCloseRecepcionAssistant}
          onUseDraft={handleUseAssistantDraft}
        />
      )}

      {despachoFormOpen && (
        <DespachoFormModal
          open={despachoFormOpen}
          onClose={handleCloseDespachoForm}
          onSave={addDespacho}
          items={items}
          movimientos={movimientos}
          catalogos={catalogos}
          onAddCatalogo={addCatalogo}
          today={today}
          user={user}
          validaciones={validaciones}
          showToast={showToast}
        />
      )}

      {importarDespachosOpen && (
        <ImportarDespachosModal
          open={importarDespachosOpen}
          onClose={handleCloseImportarDespachos}
          items={items}
          movimientos={movimientos}
          validaciones={validaciones}
          showToast={showToast}
          refreshData={refreshData}
        />
      )}

      {importarRecepcionesLoteOpen && (
        <ImportarRecepcionesLoteModal
          open={importarRecepcionesLoteOpen}
          onClose={handleCloseImportarRecepcionesLote}
          showToast={showToast}
          refreshData={refreshData}
          today={today}
        />
      )}

      {headersModalOpen && (
        <HeadersConfigModal
          open={headersModalOpen}
          onClose={handleCloseHeadersModal}
          customHeaders={customHeaders}
          onSave={handleSaveHeaders}
        />
      )}

      <AIAssistantWidget statuses={statuses} ejecuciones={ejecuciones} items={items} movimientos={movimientos} user={user} />
      <TempGrantWatcher user={user} />
      <TourGuide
        active={tourActive}
        user={user}
        view={view}
        stepIndex={tourStepIndex}
        onStepChange={setTourStepIndex}
        onNavigate={setView}
        onFinish={handleFinishTour}
      />
    </AppShell>
    </QuickActionProvider>
    </AIAssistantProvider>
    </LayoutConfigProvider>
    </LiveLocationProvider>
    </PresenceProvider>
    </OfflineProvider>
  );
}
