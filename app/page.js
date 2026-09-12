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
import PickingTicketAssistantModal from '@/components/business/despachos/PickingTicketAssistantModal';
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

// avisa la vista actual a Presence, para el indicador de "conectados" del Header ("Rodrigo — en Recepciones")
// va aparte porque tiene que estar DENTRO de PresenceProvider para leer su contexto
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

  // sync en tiempo real vía Supabase Realtime, ver useRealtimeSync.js. Solo con sesión, estado en el semáforo del Header.
  // activitySignal sube con cada cambio real (recepción, despacho, chequeo...) — lo usan vistas con resumen propio
  // (RankingView, "Avance por Turno") para refrescarse sin esperar su poll
  const [activitySignal, setActivitySignal] = useState(0);
  const bumpActivitySignal = useCallback(() => setActivitySignal((s) => s + 1), []);
  const realtimeStatus = useRealtimeSync({ enabled: !!user, setItems, setMovimientos, refreshData, onActivityChange: bumpActivitySignal });

  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // modo mantenimiento (supabase/migrations/2026_modo_mantenimiento.sql): consulta al cargar y cada minuto.
  // el backend ya rechaza todo vía requireRole, esto es solo la pantalla. accesoSoporte deja a Soporte
  // llegar al login para poder apagarlo
  const [mantenimiento, setMantenimiento] = useState(null);
  const [accesoSoporte, setAccesoSoporte] = useState(false);
  useEffect(() => {
    let cancelado = false;
    const consultar = async () => {
      try {
        // con timeout: en 2G/3G lenta un fetch sin límite se queda esperando y la app parece no abrir
        const res = await fetchWithTimeout('/api/status/mantenimiento', {}, 6000);
        if (!res.ok) throw new Error('status no ok');
        const data = await res.json();
        if (!cancelado) setMantenimiento(data);
      } catch {
        // ojo: la primera consulta tiene que resolver algo sí o sí, si no `mantenimiento` queda null
        // y el render de abajo se queda pegado en la pantalla de carga para siempre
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

  // Preservación y Calidad entran directo al Centro de Preservación, el resto al Dashboard — una vez por sesión
  const hasSetInitialView = useRef(false);
  useEffect(() => {
    if (user) {
      if (!hasSetInitialView.current) {
        hasSetInitialView.current = true;
        setView(getDefaultViewForRole(user.role));
        // el fetch inicial de useAppData corrió antes del login y volvió 401, recién acá hay cookie de sesión
        refreshData();
      }
    } else {
      hasSetInitialView.current = false;
    }
  }, [user, refreshData]);

  // arranca solo una vez, cuando el server confirma tourCompletado === false explícito (no undefined,
  // que es solo el cache viejo de localStorage). Se rearma al cerrar sesión.
  //
  // ojo con las deps: tiene que ser tourCompletado + !!user, nunca el objeto `user` entero. useAuth
  // llama setUser con referencia nueva en cada poll (5s) aunque el contenido no cambie, y eso reiniciaba
  // el timeout de 900ms una y otra vez antes de que llegara a dispararse.
  const [tourActive, setTourActive] = useState(false);
  // el paso también vive acá y no en TourGuide.jsx: ese componente se remonta al cambiar `view`
  // (cuelga de providers que se recrean), así que como estado local perdía el progreso en cada paso.
  // app/page.js nunca se remonta.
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
  const [pickingTicketAssistantOpen, setPickingTicketAssistantOpen] = useState(false);
  const [importarRecepcionesLoteOpen, setImportarRecepcionesLoteOpen] = useState(false);
  const [forceDeleteChecked, setForceDeleteChecked] = useState(false);
  const [forceDeleting, setForceDeleting] = useState(false);

  // sin memo a propósito: una tablet que queda abierta de un turno a otro necesita el día real, no el de carga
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
    // apaga las transiciones antes de cambiar tema, si no se anima de a un elemento por vez y se ve trabado
    document.documentElement.classList.add('no-theme-transition');
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      localStorage.setItem('noatum_theme', next);
      // igual que noatum_density_changed: componentes que no reciben theme por prop (AppContent.jsx)
      // pero necesitan el valor en JS (la grilla de canvas de Materiales) escuchan este evento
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
  const handleOpenPickingTicketAssistant = useCallback(() => setPickingTicketAssistantOpen(true), []);
  const handleClosePickingTicketAssistant = useCallback(() => setPickingTicketAssistantOpen(false), []);
  const handleUseAssistantDraft = useCallback((draft) => {
    setRecepcionAssistantOpen(false);
    setRecepcionInitialData(draft);
    setNuevaRecepcionOpen(true);
  }, []);
  // el Excel se parsea en el cliente (lib/excel/recepcionesExcel.js), solo precarga líneas para revisar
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

  // badge de la barra inferior, mismo patrón que el contador de no leídos de Mail — solo vencidos de preservación por ahora
  const navBadges = useMemo(() => {
    const vencidos = statuses.filter((s) => s.estado === 'Atrasado').length;
    return vencidos > 0 ? { ejecuciones: vencidos } : {};
  }, [statuses]);

  if (loading) {
    return <LoadingScreen />;
  }

  // espera a saber si hay mantenimiento antes de mostrar nada, si no el login aparece un instante y luego se tapa
  if (mantenimiento === null && !esSoporte) {
    return <LoadingScreen />;
  }

  // con mantenimiento activo solo Soporte pasa; "Acceso Soporte" muestra el login normal, que rechaza a cualquier otro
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
        handleOpenPickingTicketAssistant={handleOpenPickingTicketAssistant}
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

      {pickingTicketAssistantOpen && (
        <PickingTicketAssistantModal
          open={pickingTicketAssistantOpen}
          onClose={handleClosePickingTicketAssistant}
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
