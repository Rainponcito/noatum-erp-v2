import React from 'react';
import { PackagePlus, PackageMinus, ShieldAlert } from 'lucide-react';
import Dashboard from '@/components/business/Dashboard';
import ItemsView from '@/components/business/ItemsView';
import MovimientoTipoView from '@/components/business/MovimientoTipoView';
import CentroPreservacionView from '@/components/business/CentroPreservacionView';
import AuditoriaView from '@/components/business/AuditoriaView';
import MovimientosView from '@/components/business/MovimientosView';
import GuiasDespachoView from '@/components/business/GuiasDespachoView';
import MapaBodegaView from '@/components/business/MapaBodegaView';
import CargaDescargaView from '@/components/business/CargaDescargaView';
import RankingView from '@/components/business/RankingView';
import CamionesTurnoView from '@/components/business/CamionesTurnoView';
import TorreControlView from '@/components/business/TorreControlView';
import HistorialActividadView from '@/components/business/HistorialActividadView';
import AdminView from '@/components/business/AdminView';
import PerfilView from '@/components/business/PerfilView';
import EmptyState from '@/components/ui/EmptyState';
import { canAccessModule } from '@/lib/permissions';

function AppContent({
  view,
  statuses,
  movimientos,
  ejecuciones,
  catalogos,
  user,
  onLogout,
  customHeaders,
  validaciones,
  stockTransitions,
  prefillItemId,
  online,
  syncQueueLength,
  loadError,
  editItem,
  paintItems,
  deleteItem,
  deleteItemsBulk,
  deletingId,
  addCatalogo,
  deleteCatalogo,
  handleOpenHeadersConfig,
  exportToExcel,
  handleOpenRecepcionForm,
  handleOpenNuevaRecepcion,
  handleOpenRecepcionAssistant,
  onImportRecepcionExcel,
  handleOpenImportarRecepcionesLote,
  handleOpenDespachoForm,
  handleOpenImportarDespachos,
  editMovimiento,
  paintMovimientos,
  deleteMovimiento,
  ajustarStock,
  addEjecucion,
  linkEjecucion,
  clearPrefill,
  handleQuickCheck,
  handleBottomNavChange,
  onUpdateUser,
  showToast,
  refreshData,
  activitySignal,
  onStartTour,
}) {
  // Guarda de acceso centralizada: cubre cualquier camino que cambie
  // `view` (Sidebar, BottomNavBar, o llamadas directas como
  // handleQuickCheck desde el Dashboard), no solo el clic del menú. Un
  // rol sin permiso para el módulo actual nunca llega a renderizarlo.
  if (!canAccessModule(user?.role, view)) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Acceso restringido"
        subtitle="Tu rol no tiene permiso para ver esta sección. Si crees que es un error, contacta a Soporte."
      />
    );
  }

  switch (view) {
    case 'dashboard':
      return (
        <Dashboard
          statuses={statuses}
          movimientos={movimientos}
          items={statuses.map(s => s.item)}
          catalogos={catalogos}
          onQuickCheck={handleQuickCheck}
          onNavigate={handleBottomNavChange}
          online={online}
          syncQueueLength={syncQueueLength}
          loadError={loadError}
          onRetry={refreshData}
        />
      );

    case 'items':
      return (
        <ItemsView 
          statuses={statuses} 
          movimientos={movimientos} 
          ejecuciones={ejecuciones} 
          catalogos={catalogos}
          onEditItem={editItem}
          onPaintItems={paintItems}
          onAjustarStock={ajustarStock}
          onEditMovimiento={editMovimiento}
          onAddCatalogo={addCatalogo}
          customHeaders={customHeaders}
          onOpenHeadersConfig={handleOpenHeadersConfig}
          exportToExcel={exportToExcel}
          validaciones={validaciones}
          onDeleteItem={deleteItem}
          deletingId={deletingId}
          onDeleteItemsBulk={deleteItemsBulk}
          user={user}
          refreshData={refreshData}
          showToast={showToast}
        />
      );

    case 'recepciones':
      return (
        <MovimientoTipoView 
          tipo="Entrada" 
          movimientos={movimientos} 
          items={statuses.map(s => s.item)} 
          onOpenForm={handleOpenRecepcionForm}
          onOpenNuevaRecepcion={handleOpenNuevaRecepcion}
          onOpenRecepcionAssistant={handleOpenRecepcionAssistant}
          onImportRecepcionExcel={onImportRecepcionExcel}
          onOpenImportarRecepcionesLote={handleOpenImportarRecepcionesLote}
          emptyIcon={PackagePlus}
          user={user}
          customHeaders={customHeaders}
          stockTransitions={stockTransitions}
          onEditMovimiento={editMovimiento}
          onPaintMovimientos={paintMovimientos}
          onEditItem={editItem}
          onDeleteMovimiento={deleteMovimiento}
          onOpenHeadersConfig={handleOpenHeadersConfig}
          exportToExcel={exportToExcel}
          validaciones={validaciones}
          refreshData={refreshData}
          showToast={showToast}
        />
      );

    case 'despachos':
      return (
        <MovimientoTipoView 
          tipo="Salida" 
          movimientos={movimientos} 
          items={statuses.map(s => s.item)} 
          onOpenForm={handleOpenDespachoForm}
          onOpenImportarDespachos={handleOpenImportarDespachos}
          emptyIcon={PackageMinus}
          user={user}
          customHeaders={customHeaders}
          stockTransitions={stockTransitions}
          onEditMovimiento={editMovimiento}
          onPaintMovimientos={paintMovimientos}
          onEditItem={editItem}
          onDeleteMovimiento={deleteMovimiento}
          onOpenHeadersConfig={handleOpenHeadersConfig}
          exportToExcel={exportToExcel}
          validaciones={validaciones}
          refreshData={refreshData}
          showToast={showToast}
        />
      );

    case 'stock':
      return (
        <ItemsView 
          statuses={statuses} 
          movimientos={movimientos} 
          ejecuciones={ejecuciones} 
          catalogos={catalogos}
          onEditItem={editItem}
          onPaintItems={paintItems}
          onAjustarStock={ajustarStock}
          onEditMovimiento={editMovimiento}
          onAddCatalogo={addCatalogo}
          customHeaders={customHeaders}
          onOpenHeadersConfig={handleOpenHeadersConfig}
          exportToExcel={exportToExcel}
          onDeleteItem={deleteItem}
          deletingId={deletingId}
          onDeleteItemsBulk={deleteItemsBulk}
          user={user}
          refreshData={refreshData}
          showToast={showToast}
        />
      );

    case 'preservacion-resumen':
    case 'ejecuciones':
      return (
        <CentroPreservacionView
          key={view}
          initialTab={view === 'preservacion-resumen' ? 'resumen' : 'materiales'}
          summaryOnly={view === 'preservacion-resumen'}
          ejecuciones={ejecuciones}
          items={statuses.map(s => s.item)}
          statuses={statuses}
          movimientos={movimientos}
          catalogos={catalogos}
          onEditItem={editItem}
          onPaintItems={paintItems}
          onAjustarStock={ajustarStock}
          onEditMovimiento={editMovimiento}
          onAddEjecucion={addEjecucion}
          prefillItemId={prefillItemId}
          clearPrefill={clearPrefill}
          user={user}
          customHeaders={customHeaders}
          onOpenHeadersConfig={handleOpenHeadersConfig}
          exportToExcel={exportToExcel}
          validaciones={validaciones}
          refreshData={refreshData}
          showToast={showToast}
        />
      );

    case 'movimientos':
      return (
        <MovimientosView
          movimientos={movimientos}
          items={statuses.map(s => s.item)}
          customHeaders={customHeaders}
          stockTransitions={stockTransitions}
          onOpenHeadersConfig={handleOpenHeadersConfig}
          exportToExcel={exportToExcel}
          validaciones={validaciones}
        />
      );

    case 'guias-despacho':
      return <GuiasDespachoView user={user} showToast={showToast} />;

    case 'mapa-bodega':
      return <MapaBodegaView user={user} statuses={statuses} showToast={showToast} />;

    case 'carga-descarga':
      return <CargaDescargaView showToast={showToast} />;

    case 'ranking':
      return <RankingView user={user} activitySignal={activitySignal} showToast={showToast} />;

    case 'camiones':
      return <CamionesTurnoView showToast={showToast} />;

    case 'torre-control':
      return <TorreControlView statuses={statuses} movimientos={movimientos} onExit={() => handleBottomNavChange('dashboard')} />;

    case 'historial-actividad':
      return <HistorialActividadView showToast={showToast} activitySignal={activitySignal} />;

    case 'auditoria':
      return <AuditoriaView user={user} />;

    case 'admin':
      return (
        <AdminView 
          statuses={statuses} 
          catalogos={catalogos} 
          onEditItem={editItem} 
          onDeleteItem={deleteItem}
          deletingId={deletingId} 
          onDeleteItemsBulk={deleteItemsBulk}
          onAddCatalogo={addCatalogo} 
          onDeleteCatalogo={deleteCatalogo}
          user={user}
          customHeaders={customHeaders}
          onOpenHeadersConfig={handleOpenHeadersConfig}
          exportToExcel={exportToExcel}
          showToast={showToast}
        />
      );

    case 'perfil':
      return (
        <PerfilView
          user={user}
          onUpdateUser={onUpdateUser}
          onLogout={onLogout}
          showToast={showToast}
          onOpenHeadersConfig={handleOpenHeadersConfig}
          onStartTour={onStartTour}
        />
      );

    default:
      return null;
  }
}

// AppContent no recibe `theme` como prop (los estilos de tema los
// resuelve Tailwind vía la clase .theme-dark en un ancestro, en CSS
// puro) — pero sin memo, cambiar el tema igual re-renderiza todo este
// árbol (Dashboard, tablas grandes, gráficos) porque el estado `theme`
// vive en el mismo componente padre (app/page.js) que el resto de los
// datos. Eso es lo que se sentía "trabado" al cambiar de tema en
// dispositivos con menos potencia (tablets Android) — no era un
// problema de animación CSS, sino de recalcular un árbol pesado que no
// tenía por qué cambiar. Con memo, un toggle de tema ya no fuerza este
// re-render.
export default React.memo(AppContent);
