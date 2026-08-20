import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sun, Moon, ChevronDown, ChevronRight, LogOut, User, Users, MapPin, Bot, X, MoreHorizontal } from 'lucide-react';
import { NAV_ITEMS } from './Sidebar';
import UserSwitcherList from '@/components/ui/UserSwitcherList';
import { getAccentStyleVars, getInitialsAvatarClass, getProfileAccent, getProfilePreferences, PROFILE_PREFS_EVENT } from '@/lib/userPreferences';
import { usePresenceContext } from '@/lib/context/PresenceContext';
import { roleLabel } from '@/lib/permissions';
import { useAIAssistantContext, VIEW_LABELS } from '@/components/ui/AIAssistantContext';
import { actividadService } from '@/lib/services/actividadService';
import TurnoBadge from '@/components/ui/TurnoBadge';
import AvatarImg from '@/components/ui/AvatarImg';

const ROLE_LABEL_STYLES = {
  admin: 'bg-red-500/10 text-red-500 border-red-500/20',
  operador: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
  preservacion: 'bg-violet-500/10 text-violet-500 border-violet-500/20',
  operador_grua: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
};

export default function Header({
  saving,
  online,
  realtimeStatus,
  user,
  onLogout,
  onUpdateUser,
  view,
  theme,
  onToggleTheme,
  sidebarCollapsed,
  onNavigate
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // 'main': Mi Perfil / Cambiar de usuario / Cerrar sesión.
  // 'switch': lista de cuentas recientes, inline en el mismo popover.
  const [menuView, setMenuView] = useState('main');
  const menuRef = useRef(null);
  const [presenceOpen, setPresenceOpen] = useState(false);
  const presenceRef = useRef(null);
  const [turnoOpen, setTurnoOpen] = useState(false);
  const turnoRef = useRef(null);
  // Botón "···" mobile: en vez de mostrar tema/turno siempre sueltos en
  // el header (se sentía cargado) o esconderlos dentro de otro menú
  // (quedaban difíciles de encontrar), se despliegan en fila al tocar
  // "···" — mismo criterio que la barra de Safari en iPhone.
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);
  const current = NAV_ITEMS.find((item) => item.key === view) || NAV_ITEMS[0];
  const [profilePreferences, setProfilePreferences] = useState(() => getProfilePreferences(user?.username));
  const profileAccent = getProfileAccent(profilePreferences);
  const { online: onlineUsers } = usePresenceContext();
  const { open: aiOpen, setOpen: setAiOpen } = useAIAssistantContext();

  // Estado de la rotación 8x6 (Turno A/B) — ocupa el espacio que antes
  // tenía el selector de tamaño de celda. Se pide una vez al montar: solo
  // cambia una vez al día (a las 13:00, en la entrega de turno), así que
  // no hace falta refrescarlo en vivo.
  const [turno, setTurno] = useState(null);
  useEffect(() => {
    let cancelled = false;
    actividadService.getTurnoActual()
      .then((res) => { if (!cancelled) setTurno(res); })
      .catch(() => {}); // pastilla informativa, no crítica: si falla, simplemente no se muestra
    return () => { cancelled = true; };
  }, []);

  // Semáforo de sincronización en tiempo real (Supabase Realtime): sin
  // conexión de red le gana a todo, después el estado del canal manda.
  // 'realtimeStatus' es opcional a propósito — las vistas que todavía no
  // enganchan Realtime (fuera de Stock/Movimientos, ver useRealtimeSync)
  // caen al indicador de red de siempre.
  const syncIndicator = !online
    ? { dot: 'bg-red-600 dark:bg-red-500', label: 'Sin conexión', tone: 'border-red-500 bg-red-100 dark:bg-red-950/40 text-red-800 dark:text-red-400' }
    : realtimeStatus === 'connected'
    ? { dot: 'bg-emerald-600 dark:bg-emerald-400', label: 'Conectado', tone: 'border-emerald-500 bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-300' }
    : realtimeStatus === 'connecting' || realtimeStatus === 'reconnecting'
    ? { dot: 'bg-amber-600 dark:bg-amber-500', label: 'Reconectando', tone: 'border-amber-500 bg-amber-100 dark:bg-slate-900 text-amber-800 dark:text-amber-500' }
    : realtimeStatus === 'disconnected'
    ? { dot: 'bg-red-600 dark:bg-red-500', label: 'Sin conexión', tone: 'border-red-500 bg-red-100 dark:bg-red-950/40 text-red-800 dark:text-red-400' }
    : { dot: 'bg-emerald-600 dark:bg-emerald-400', label: 'Sincronizado', tone: 'border-emerald-500 bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-300' };

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
      if (presenceRef.current && !presenceRef.current.contains(e.target)) {
        setPresenceOpen(false);
      }
      if (turnoRef.current && !turnoRef.current.contains(e.target)) {
        setTurnoOpen(false);
      }
      if (moreRef.current && !moreRef.current.contains(e.target)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!menuOpen) setMenuView('main');
  }, [menuOpen]);

  useEffect(() => {
    setProfilePreferences(getProfilePreferences(user?.username));
    const handler = (event) => {
      if (event.detail?.username === user?.username) setProfilePreferences(event.detail.preferences);
    };
    window.addEventListener(PROFILE_PREFS_EVENT, handler);
    return () => window.removeEventListener(PROFILE_PREFS_EVENT, handler);
  }, [user?.username]);


  return (
    <header
      className={`sticky top-0 z-30 border-b transition-[margin] duration-75 select-none
        bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800
        pt-[env(safe-area-inset-top)]
        ${sidebarCollapsed ? 'md:ml-[76px]' : 'md:ml-[248px]'}`}
    >
      <div className="flex h-12 sm:h-16 items-center justify-between gap-3 px-4 sm:px-6">
        {/* Title: en mobile solo el nombre de la sección — repetir la
            marca ("Gestión operativa Noatum Logistics") en cada pantalla
            se lee como el eslogan fijo de un sitio web, no como una app
            nativa (Gmail no repite "Google Mail" arriba de cada bandeja). */}
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white sm:text-base leading-none">
            {current.label}
          </p>
          <p className="hidden md:block truncate text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider mt-1">
            Gestión operativa Noatum Logistics
          </p>
        </div>

        {/* Action Panel */}
        <div className="flex items-center gap-2 sm:gap-3">

          {/* Grupo de acciones rápidas, SOLO en mobile (md:hidden): IA
              siempre visible + botón "···" que despliega tema y turno en
              fila (deslizan desde la derecha, como la barra de Safari en
              iPhone al tocar "···") — mostrarlos siempre sueltos se
              sentía cargado, esconderlos en otro menú los hacía difíciles
              de encontrar. El avatar (identidad de la cuenta) queda al
              final, separado. En escritorio el Sidebar ya tiene su propio
              selector de tema y su propio panel de usuario (abajo del
              todo), así que mostrar esto acá también los duplicaría; el
              botón de IA de escritorio vive aparte, flotando abajo a la
              derecha (ver AIAssistantWidget.jsx). */}
          <div className="flex items-center gap-1.5 md:hidden" ref={moreRef}>
            <button
              type="button"
              onClick={() => setAiOpen((v) => !v)}
              title={aiOpen ? 'Cerrar asistente de IA' : 'Abrir asistente de IA'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border cursor-pointer transition-all active:scale-90 ${
                aiOpen
                  ? 'border-blue-500 bg-blue-500 text-white'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              {aiOpen ? <X size={16} /> : <Bot size={16} />}
            </button>

            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              title="Más opciones"
              aria-label="Más opciones"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border cursor-pointer transition-all active:scale-90 ${
                moreOpen
                  ? 'border-blue-500 bg-blue-500 text-white'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <MoreHorizontal size={16} />
            </button>

            <AnimatePresence initial={false}>
              {moreOpen && (
                <motion.div
                  initial={{ width: 0, opacity: 0 }}
                  animate={{ width: 'auto', opacity: 1 }}
                  exit={{ width: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="flex items-center gap-1.5 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-amber-400 cursor-pointer transition-transform active:scale-90"
                  >
                    {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                  </button>

                  {turno && (
                    <div className="relative" ref={turnoRef}>
                      <button
                        type="button"
                        onClick={() => setTurnoOpen((v) => !v)}
                        title="Estado de la rotación de turnos 8x6"
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-black cursor-pointer transition-transform active:scale-90 ${
                          turno.activo === 'A'
                            ? 'border-amber-500 bg-amber-100 dark:bg-slate-900 text-amber-800 dark:text-amber-500'
                            : 'border-indigo-500 bg-indigo-100 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300'
                        }`}
                      >
                        {turno.activo}
                      </button>

                      {turnoOpen && (
                        <div className="absolute left-0 top-11 z-50 w-48 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2 shadow-premium">
                          <div className="flex flex-col gap-1.5">
                            <TurnoBadge turno={turno} />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Sincronización en tiempo real */}
          <div
            title="Estado de la sincronización en tiempo real"
            className={`hidden items-center gap-2 rounded-md border-2 px-3 py-1.5 text-xs font-bold sm:flex ${syncIndicator.tone}`}
          >
            <span className={`h-2 w-2 rounded-full ${syncIndicator.dot} ${saving || syncIndicator.label === 'Reconectando' ? 'animate-pulse' : ''}`} />
            <span>{saving ? 'Guardando…' : syncIndicator.label}</span>
          </div>

          {/* Quién está conectado ahora mismo (estilo lista de miembros
              de Discord), vía Supabase Realtime Presence — ver
              lib/hooks/usePresence.js. Visible en todos los tamaños: en
              mobile es igual de útil (saber quién más está trabajando
              ahora), y el botón es compacto de sobra para el header
              angosto. */}
          {user && (
            <div className="relative" ref={presenceRef}>
              <button
                type="button"
                onClick={() => setPresenceOpen((p) => !p)}
                title={online ? 'Quién está conectado ahora' : 'Sin conexión: no se puede ver quién está conectado'}
                className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors cursor-pointer md:h-auto md:rounded-md md:border-2 md:px-2.5 md:py-1.5 ${
                  online
                    ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-400 dark:hover:border-emerald-500'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-400 dark:text-slate-600'
                }`}
              >
                <Users size={13} className={online ? 'text-slate-450' : 'text-slate-400 dark:text-slate-600'} />
                <span>{online ? onlineUsers.length : '—'}</span>
              </button>

              {presenceOpen && (
                <div className="absolute right-0 top-11 z-50 w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2 shadow-premium">
                  <p className="px-2 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-450">
                    {online ? `Conectados ahora (${onlineUsers.length})` : 'Conectados ahora'}
                  </p>
                  <div className="max-h-72 space-y-0.5 overflow-y-auto">
                    {!online ? (
                      <p className="px-2 py-3 text-center text-xs text-slate-450">Sin conexión: no se puede ver quién está conectado. Se actualiza solo cuando vuelva la conexión.</p>
                    ) : onlineUsers.length === 0 ? (
                      <p className="px-2 py-3 text-center text-xs text-slate-450">Nadie más conectado.</p>
                    ) : (
                      onlineUsers.map((u) => (
                        <div key={u.username} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-900">
                          <div className="relative shrink-0">
                            <AvatarImg
                              src={u.avatar}
                              alt={u.name}
                              className="h-7 w-7 rounded-full object-cover"
                              fallback={
                                <span className="grid h-7 w-7 place-items-center rounded-full bg-slate-200 dark:bg-slate-800 text-[11px] font-black text-slate-600 dark:text-slate-300">
                                  {String(u.name || u.username).slice(0, 1).toUpperCase()}
                                </span>
                              }
                            />
                            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-950 bg-emerald-500" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">
                              {u.name || u.username}{u.username === user?.username ? ' (tú)' : ''}
                            </p>
                            {(u.zone || VIEW_LABELS[u.view]) && (
                              <p className="flex items-center gap-1 truncate text-[10px] font-semibold text-slate-450">
                                {u.zone && (
                                  <span className="flex items-center gap-0.5">
                                    <MapPin size={10} className="shrink-0" />
                                    {u.zone}
                                  </span>
                                )}
                                {u.zone && VIEW_LABELS[u.view] && <span>·</span>}
                                {VIEW_LABELS[u.view] && <span className="truncate">{VIEW_LABELS[u.view]}</span>}
                              </p>
                            )}
                          </div>
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${ROLE_LABEL_STYLES[u.role] || 'bg-slate-500/10 text-slate-500 border-slate-500/20'}`}>
                            {roleLabel(u.role)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="relative md:hidden" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              style={getAccentStyleVars(profilePreferences)}
              className={`flex items-center gap-1.5 rounded-full border p-1 pr-2 shadow-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer ${profileAccent.card}`}
            >
              <AvatarImg
                src={user?.avatar}
                alt={user?.name}
                className={`h-7 w-7 rounded-full object-cover ${profileAccent.avatarRing}`}
                fallback={
                  <span className={`grid h-7 w-7 place-items-center rounded-full border text-xs font-black ${getInitialsAvatarClass(profilePreferences)}`}>
                    {String(user?.name || 'U').slice(0, 1).toUpperCase()}
                  </span>
                }
              />
              <ChevronDown size={14} className="text-slate-500 dark:text-slate-400" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-12 z-50 w-56 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2 shadow-premium">
                {menuView === 'main' ? (
                  <>
                    <div className="border-b px-3 py-2 border-slate-100 dark:border-slate-800/80">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{user?.name}</p>
                      <p className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase mt-0.5">{roleLabel(user?.role)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setMenuOpen(false); onNavigate?.('perfil'); }}
                      className="mt-1.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition-all active:scale-[0.97] cursor-pointer"
                    >
                      <User size={14} className="text-slate-500" />
                      <span>Mi Perfil</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMenuView('switch')}
                      className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition-all active:scale-[0.97] cursor-pointer"
                    >
                      <Users size={14} className="text-slate-500" />
                      <span>Cambiar de usuario</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMenuOpen(false); onLogout?.(); }}
                      className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-red-600 dark:text-red-500 hover:bg-red-50 dark:hover:bg-slate-900 transition-all active:scale-[0.97] cursor-pointer border-t border-slate-105 dark:border-slate-800/80 pt-2"
                    >
                      <LogOut size={14} />
                      <span>Cerrar sesión</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setMenuView('main')}
                      className="flex w-full items-center gap-1.5 px-2 py-1.5 mb-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <ChevronRight size={12} className="rotate-180" />
                      <span>Cuentas de este dispositivo</span>
                    </button>
                    <UserSwitcherList
                      onSwitched={(switchedUser) => { setMenuOpen(false); onUpdateUser?.(switchedUser); }}
                      onLogout={onLogout}
                    />
                  </>
                )}
              </div>
            )}
          </div>

          {/* Estado de la rotación 8x6 — reemplaza el selector de tamaño
              de celda que vivía acá (se movió a Perfil >
              Personalización). Desktop/tablet: los 2 chips siempre a la
              vista, hay lugar de sobra. En mobile va la versión
              compacta de arriba (botón + popover). */}
          <div className="hidden items-center gap-2 sm:flex">
            <TurnoBadge turno={turno} />
          </div>
        </div>
      </div>
    </header>
  );
}
