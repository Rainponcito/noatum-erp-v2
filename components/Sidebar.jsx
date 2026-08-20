import React, { useState, useEffect, useRef } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import {
  LayoutDashboard,
  Warehouse,
  Boxes,
  Sparkles,
  History,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  PackagePlus,
  PackageMinus,
  ClipboardCheck,
  ListChecks,
  MapPin,
  Trophy,
  Truck,
  ShieldCheck,
  Tv,
  Sun,
  Moon,
  ChevronRight,
  ChevronDown,
  User,
  Users,
  LogOut,
  GripVertical,
  Pencil,
  Check,
} from 'lucide-react';
import { canAccessModule, roleLabel } from '@/lib/permissions';
import { getAccentStyleVars, getInitialsAvatarClass, getProfileAccent, getProfilePreferences, PROFILE_PREFS_EVENT } from '@/lib/userPreferences';
import UserSwitcherList from '@/components/ui/UserSwitcherList';
import AvatarImg from '@/components/ui/AvatarImg';
import { useLayoutConfigContext } from '@/lib/context/LayoutConfigContext';
import { reorderByKeys } from '@/lib/layoutOrder';

// `group` agrupa el menú de escritorio en secciones plegables (ver
// GROUPS más abajo) — es metadata fija por módulo, no algo que Soporte
// reordene: lo único personalizable es el ORDEN dentro de cada grupo
// (ver navOrder/reorderByKeys). `undefined` = fuera de cualquier grupo,
// siempre arriba de todo (hoy solo "Inicio").
export const NAV_ITEMS = [
  { key: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
  { key: 'items', label: 'Materiales', icon: Warehouse, group: 'operaciones' },
  { key: 'recepciones', label: 'Recepciones', icon: PackagePlus, group: 'operaciones' },
  { key: 'despachos', label: 'Despachos', icon: PackageMinus, group: 'operaciones' },
  { key: 'stock', label: 'Stock', icon: Boxes, group: 'operaciones' },
  { key: 'mapa-bodega', label: 'Mapa de Bodega', icon: MapPin, group: 'operaciones' },
  { key: 'guias-despacho', label: 'Guías a chequear', icon: ClipboardCheck, group: 'operaciones' },
  { key: 'carga-descarga', label: 'Carga/Descarga Camión', icon: Truck, group: 'operaciones' },
  { key: 'preservacion-resumen', label: 'Resumen', icon: LayoutDashboard, group: 'preservacion' },
  { key: 'ejecuciones', label: 'Centro de Preservación', icon: Sparkles, group: 'preservacion' },
  { key: 'movimientos', label: 'Historial', icon: History, group: 'reportes' },
  { key: 'ranking', label: 'Histórico de Turnos', icon: Trophy, group: 'reportes' },
  { key: 'camiones', label: 'Camiones por Turno', icon: Truck, group: 'reportes' },
  { key: 'torre-control', label: 'Torre de Control', icon: Tv, group: 'reportes' },
  { key: 'historial-actividad', label: 'Historial de Actividad', icon: ShieldCheck, group: 'reportes' },
  { key: 'auditoria', label: 'Auditoría', icon: ListChecks, group: 'reportes' },
  { key: 'admin', label: 'Soporte', icon: KeyRound, group: 'sistema' },
];

export const GROUPS = [
  { key: 'operaciones', label: 'Operaciones' },
  { key: 'preservacion', label: 'Preservación' },
  { key: 'reportes', label: 'Reportes y control' },
  { key: 'sistema', label: 'Sistema' },
];

// Fila de un módulo mientras Soporte está reordenando el menú: agarradera
// propia (GripVertical) con dragListener={false} + dragControls, para
// que arrastrar solo funcione desde ahí — el resto de la fila no navega
// mientras se está editando el orden, así no hay forma de "arrastrar sin
// querer" y terminar en otra pantalla.
function NavItemRow({ item, collapsed }) {
  const controls = useDragControls();
  const Icon = item.icon;
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="flex w-full items-center gap-2 rounded-md border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-300 font-sans select-none"
    >
      <span
        onPointerDown={(e) => controls.start(e)}
        className="flex h-7 w-7 shrink-0 cursor-grab items-center justify-center rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 active:cursor-grabbing touch-none"
      >
        <GripVertical size={16} />
      </span>
      <Icon size={18} strokeWidth={2} className="shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Reorder.Item>
  );
}

// Botón de un módulo en el menú normal (no-edición) — extraído para no
// repetir el mismo JSX una vez por ítem suelto y otra vez por cada grupo.
function NavButton({ item, active, collapsed, onNavigate }) {
  const Icon = item.icon;
  return (
    <button
      onClick={() => onNavigate(item.key)}
      title={collapsed ? item.label : undefined}
      className={`group flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-bold transition-colors duration-75 cursor-pointer font-sans border-2
        ${
          active
            ? 'bg-blue-100 dark:bg-slate-800 text-blue-700 dark:text-blue-400 border-blue-500 dark:border-blue-500 shadow-sm'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-900 border-transparent'
        }`}
    >
      <Icon size={20} strokeWidth={active ? 2.5 : 2} className="shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </button>
  );
}

export default function Sidebar({ view, onNavigate, collapsed, onToggle, user, theme, onToggleTheme, onLogout, onUpdateUser }) {
  const { navOrder, canEdit, setNavOrder } = useLayoutConfigContext();
  const [editingNav, setEditingNav] = useState(false);
  // Secciones plegables (Operaciones, Preservación, ...) — todas
  // arrancan abiertas; plegar una es una preferencia liviana de sesión,
  // no hace falta persistirla.
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const toggleGroup = (key) => setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  const orderedItems = reorderByKeys(NAV_ITEMS, navOrder);
  const visibleItems = orderedItems.filter((item) => canAccessModule(user?.role, item.key));
  const [profilePreferences, setProfilePreferences] = useState(() => getProfilePreferences(user?.username));
  const profileAccent = getProfileAccent(profilePreferences);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  // 'main': Mi Perfil / Cambiar de usuario / Cerrar sesión.
  // 'switch': lista de cuentas recientes, inline en el mismo popover.
  const [menuView, setMenuView] = useState('main');
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!userMenuOpen) setMenuView('main');
  }, [userMenuOpen]);

  useEffect(() => {
    setProfilePreferences(getProfilePreferences(user?.username));
    const handler = (event) => {
      if (event.detail?.username === user?.username) setProfilePreferences(event.detail.preferences);
    };
    window.addEventListener(PROFILE_PREFS_EVENT, handler);
    return () => window.removeEventListener(PROFILE_PREFS_EVENT, handler);
  }, [user?.username]);

  return (
    <aside 
      className={`hidden md:flex fixed inset-y-0 left-0 z-40 flex-col border-r-2 transition-[width] duration-75 select-none
        bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-800
        ${collapsed ? 'w-[76px]' : 'w-[248px]'}`}
    >
      {/* Brand logo container */}
      <div className="flex h-16 items-center gap-3 border-b-2 border-slate-300 dark:border-slate-800 px-4 shrink-0">
        <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-white shadow-sm border-2 border-slate-200 p-0">
          <img src="/noatum-sidebar-logo.png" alt="Noatum" className="h-9 w-9 object-contain" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white leading-none">Noatum ERP</p>
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mt-1">Logística y preservación</p>
          </div>
        )}
      </div>

      {/* Editar orden del menú: exclusivo Soporte, cambia el orden para
          TODO el equipo (ver LayoutConfigContext) — mantener presionada
          la agarradera de cada módulo para arrastrarlo a otra posición. */}
      {canEdit && !collapsed && (
        <div className="px-3 pt-2">
          <button
            type="button"
            onClick={() => setEditingNav((v) => !v)}
            className={`flex w-full items-center justify-center gap-1.5 rounded-md border-2 py-1.5 text-[10px] font-extrabold uppercase tracking-wide cursor-pointer transition-colors ${
              editingNav
                ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-900'
            }`}
          >
            {editingNav ? <Check size={12} /> : <Pencil size={12} />}
            {editingNav ? 'Listo' : 'Editar orden del menú'}
          </button>
        </div>
      )}

      {/* Main Nav Items */}
      {editingNav ? (
        <Reorder.Group
          as="nav"
          axis="y"
          values={visibleItems}
          onReorder={(newOrder) => setNavOrder(newOrder.map((item) => item.key))}
          className="flex-1 space-y-1.5 overflow-y-auto p-3 scrollbar-none"
          aria-label="Navegación principal"
        >
          {visibleItems.map((item) => (
            <NavItemRow key={item.key} item={item} collapsed={collapsed} />
          ))}
        </Reorder.Group>
      ) : (
        <nav className="flex-1 space-y-1.5 overflow-y-auto p-3 scrollbar-none" aria-label="Navegación principal">
          {visibleItems.filter((item) => !item.group).map((item) => (
            <NavButton key={item.key} item={item} active={view === item.key} collapsed={collapsed} onNavigate={onNavigate} />
          ))}

          {GROUPS.map((g) => {
            const groupItems = visibleItems.filter((item) => item.group === g.key);
            if (groupItems.length === 0) return null;
            const isCollapsed = !!collapsedGroups[g.key];
            return (
              <div key={g.key} className="pt-2 first:pt-0">
                {!collapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(g.key)}
                    className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-450 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer transition-colors"
                  >
                    <span>{g.label}</span>
                    <ChevronDown size={12} className={`transition-transform duration-150 ${isCollapsed ? '-rotate-90' : ''}`} />
                  </button>
                )}
                {(!isCollapsed || collapsed) && (
                  <div className="mt-0.5 space-y-1.5">
                    {groupItems.map((item) => (
                      <NavButton key={item.key} item={item} active={view === item.key} collapsed={collapsed} onNavigate={onNavigate} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      )}

      {/* Bottom section with theme selector and user profile */}
      <div className="mt-auto border-t-2 border-slate-300 dark:border-slate-800/80 p-3 flex flex-col gap-3 shrink-0 relative" ref={menuRef}>
        
        {/* User Menu Popover: vista 'main' o lista inline de cuentas ('switch') */}
        {userMenuOpen && (
          <div className={`absolute bottom-16 w-56 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2 shadow-premium z-50 ${collapsed ? 'left-14' : 'left-2.5'}`}>
            {menuView === 'main' ? (
              <>
                <div className="border-b px-3 py-2 border-slate-100 dark:border-slate-800/80">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{user?.name}</p>
                  <p className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase mt-0.5">{roleLabel(user?.role)}</p>
                </div>
                <button
                  onClick={() => { setUserMenuOpen(false); onNavigate?.('perfil'); }}
                  className="mt-1.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors cursor-pointer"
                >
                  <User size={14} className="text-slate-500" />
                  <span>Mi Perfil</span>
                </button>
                <button
                  onClick={() => setMenuView('switch')}
                  className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors cursor-pointer"
                >
                  <Users size={14} className="text-slate-500" />
                  <span>Cambiar de usuario</span>
                </button>
                <button
                  onClick={() => { setUserMenuOpen(false); onLogout?.(); }}
                  className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-red-600 dark:text-red-500 hover:bg-red-50 dark:hover:bg-slate-900 transition-colors cursor-pointer border-t border-slate-105 dark:border-slate-800/80 pt-2"
                >
                  <LogOut size={14} />
                  <span>Cerrar sesión</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setMenuView('main')}
                  className="flex w-full items-center gap-1.5 px-2 py-1.5 mb-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <ChevronRight size={12} className="rotate-180" />
                  <span>Cuentas de este dispositivo</span>
                </button>
                <UserSwitcherList
                  onSwitched={(switchedUser) => { setUserMenuOpen(false); onUpdateUser?.(switchedUser); }}
                  onLogout={onLogout}
                />
              </>
            )}
          </div>
        )}

        {/* Theme Selector */}
        {!collapsed ? (
          <div>
            <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-450 dark:text-slate-500">Tema</span>
            <div className="inline-flex w-full p-0.5 rounded-lg bg-slate-150 dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80" role="group">
              <button
                type="button"
                onClick={theme === 'dark' ? onToggleTheme : undefined}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[10px] font-bold uppercase transition-all rounded-md cursor-pointer ${
                  theme === 'light'
                    ? 'bg-white text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-750 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                <Sun size={12} strokeWidth={2.5} />
                Claro
              </button>
              <button
                type="button"
                onClick={theme === 'light' ? onToggleTheme : undefined}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[10px] font-bold uppercase transition-all rounded-md cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-white dark:bg-slate-950 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-750 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                <Moon size={12} strokeWidth={2.5} />
                Oscuro
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={onToggleTheme}
            title="Cambiar tema"
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-755 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-sm cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun size={18} strokeWidth={2} /> : <Moon size={18} strokeWidth={2} />}
          </button>
        )}

        {/* Separador Visual */}
        <div className="border-t border-slate-300 dark:border-slate-800/80 w-full" />

        {/* User Profile Card */}
        {!collapsed ? (
          <button
            type="button"
            onClick={() => setUserMenuOpen(prev => !prev)}
            style={getAccentStyleVars(profilePreferences)}
            className={`group flex w-full items-center gap-2.5 rounded-xl border p-2 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${profileAccent.card}`}
          >
            <AvatarImg
              src={user?.avatar}
              alt={user?.name}
              className={`h-8 w-8 rounded-full object-cover shrink-0 ${profileAccent.avatarRing}`}
              fallback={
                <span className={`grid h-8 w-8 place-items-center rounded-full border text-xs font-black font-mono shrink-0 ${getInitialsAvatarClass(profilePreferences)}`}>
                  {String(user?.name || 'U').slice(0, 1).toUpperCase()}
                </span>
              }
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-200 leading-none">
                {user?.name}
              </p>
              <p className="truncate text-[9px] font-bold text-slate-500 dark:text-slate-450 uppercase leading-none mt-1">
                {roleLabel(user?.role)}
              </p>
            </div>
            <ChevronRight size={14} className={`shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 ${profileAccent.chevron}`} strokeWidth={2.5} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setUserMenuOpen(prev => !prev)}
            title={user?.name}
            style={getAccentStyleVars(profilePreferences)}
            className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition-all duration-200 hover:scale-105 cursor-pointer shrink-0 ${profileAccent.card}`}
          >
            <AvatarImg
              src={user?.avatar}
              alt={user?.name}
              className={`h-7 w-7 rounded-full object-cover ${profileAccent.avatarRing}`}
              fallback={
                <span className={`grid h-7 w-7 place-items-center rounded-full border text-xs font-black font-mono ${getInitialsAvatarClass(profilePreferences)}`}>
                  {String(user?.name || 'U').slice(0, 1).toUpperCase()}
                </span>
              }
            />
          </button>
        )}

        {/* Collapse Menu Trigger */}
        <div className="border-t border-slate-300 dark:border-slate-800/80 pt-2">
          <button
            onClick={onToggle}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-900 transition-colors duration-75 cursor-pointer border-2 border-transparent"
          >
            {collapsed ? <PanelLeftOpen size={20} strokeWidth={2.2} /> : <PanelLeftClose size={20} strokeWidth={2.2} />}
            {!collapsed && <span className="text-xs font-extrabold uppercase tracking-wide">Minimizar</span>}
          </button>
        </div>

      </div>
    </aside>
  );
}
