import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { User, Lock, Camera, Save, Key, Trash2, Users, LogIn, LogOut, Loader2, Palette, BadgeCheck, SlidersHorizontal, Monitor, Smartphone, MapPin, Clock, ShieldX, ShieldOff, ArrowUpDown, ArrowUp, ArrowDown, Compass, Building2, CalendarClock, Bell, BellOff, RotateCcw, PanelLeftClose } from 'lucide-react';
import { ACCENT_OPTIONS, DEFAULT_PROFILE_PREFERENCES, PALETTE_COLORS, getAccentStyleVars, getInitialsAvatarClass, getProfileAccent, getProfilePreferences, isCustomAccent, saveProfilePreferences } from '@/lib/userPreferences';
import { isPushSupported, getCurrentPushSubscription, subscribeToPush, unsubscribeFromPush } from '@/lib/push/subscribeClient';
import { roleLabel, ROLES } from '@/lib/permissions';
import { timeAgo, formatFechaHoraChile } from '@/lib/helpers';
import AccesoTemporalCard from './AccesoTemporalCard';
import MantenimientoCard from './MantenimientoCard';
import { NAV_ITEMS as SIDEBAR_NAV_ITEMS, GROUPS } from '@/components/Sidebar';
import { useLayoutConfigContext } from '@/lib/context/LayoutConfigContext';
import { reorderByKeys } from '@/lib/layoutOrder';
import AvatarImg from '@/components/ui/AvatarImg';

const NAV_ITEMS = [
  { key: 'seguridad', label: 'Mi cuenta', icon: User },
  { key: 'personalizacion', label: 'Personalización', icon: Palette },
  { key: 'sesiones', label: 'Sesiones', icon: Monitor },
  { key: 'cuentas', label: 'Cuentas', icon: Users },
];

// Interruptor tipo pastilla — puramente visual, el estado y el click
// los maneja siempre el botón que lo envuelve (ver "Menú lateral al
// abrir" y "Avisos push" en la pestaña Personalización).
function ToggleSwitch({ checked }) {
  return (
    <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-blue-500' : 'bg-slate-300 dark:bg-slate-700'}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </span>
  );
}

export default function PerfilView({ user, onUpdateUser, onLogout, showToast, onStartTour }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [avatarPreview, setAvatarPreview] = useState(user?.avatar || null);
  const [newAvatarBase64, setNewAvatarBase64] = useState(null);
  const [preferences, setPreferences] = useState(DEFAULT_PROFILE_PREFERENCES);
  const [activeTab, setActiveTab] = useState('seguridad');

  // Tamaño de celda/letra de las tablas (Materiales, Movimientos, Centro
  // de Preservación, etc.) — antes se cambiaba desde un selector en el
  // header ("Celdas Medianas"); se movió acá porque ese espacio de arriba
  // ahora lo ocupa el asistente de IA. Guardado por dispositivo, no por
  // cuenta (mismo criterio de siempre: es una preferencia de pantalla,
  // no algo que deba viajar con el usuario a otro equipo).
  const [cellDensity, setCellDensity] = useState('standard');
  useEffect(() => {
    setCellDensity(localStorage.getItem('noatum_cell_density') || 'standard');
  }, []);
  const updateCellDensity = (val) => {
    setCellDensity(val);
    localStorage.setItem('noatum_cell_density', val);
    window.dispatchEvent(new Event('noatum_density_changed'));
  };

  // Avisos push: antes solo se podían activar desde "Guías a chequear"
  // (mismo botón, mismo mecanismo — ver GuiasDespachoView.jsx), pero en
  // realidad es un permiso a nivel dispositivo/cuenta que cubre TODO lo
  // que la app manda por push (guías nuevas, solicitudes de acceso de
  // Soporte, cuentas nuevas si corresponde) — tiene más sentido que se
  // pueda prender/apagar desde Personalización, un solo lugar central.
  const [pushActivo, setPushActivo] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  useEffect(() => {
    if (!isPushSupported()) return;
    getCurrentPushSubscription().then((sub) => setPushActivo(!!sub)).catch(() => {});
  }, []);
  const handleTogglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushActivo) {
        await unsubscribeFromPush();
        setPushActivo(false);
        showToast?.('Avisos desactivados.');
      } else {
        await subscribeToPush();
        setPushActivo(true);
        showToast?.('Avisos activados: vas a recibir notificaciones de guías nuevas, solicitudes de Soporte y más.');
      }
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setPushBusy(false);
    }
  };

  // Con qué estado del menú lateral arranca la próxima vez que se abra
  // la app en este dispositivo — mismo localStorage que ya lee page.js
  // al montar (noatum_sidebar_collapsed), solo que antes no había forma
  // de fijarlo de entrada: había que colapsar el menú a mano cada vez
  // que se abría una sesión nueva en un equipo.
  const [collapseSidebarByDefault, setCollapseSidebarByDefault] = useState(false);
  useEffect(() => {
    setCollapseSidebarByDefault(localStorage.getItem('noatum_sidebar_collapsed') === 'true');
  }, []);
  const toggleCollapseSidebarByDefault = () => {
    const next = !collapseSidebarByDefault;
    setCollapseSidebarByDefault(next);
    localStorage.setItem('noatum_sidebar_collapsed', String(next));
  };

  const handleResetPreferences = () => {
    if (!window.confirm('¿Restablecer color, avatar y firma a los valores por defecto?')) return;
    setPreferences(DEFAULT_PROFILE_PREFERENCES);
    saveProfilePreferences(user?.username, DEFAULT_PROFILE_PREFERENCES);
    showToast?.('Personalización restablecida.');
  };

  const [knownAccounts, setKnownAccounts] = useState([]);
  const [switchingUsername, setSwitchingUsername] = useState(null);

  // Reordenar el menú desde mobile (Soporte): mismo dato que el
  // "Editar orden del menú" arrastrable del Sidebar de escritorio (ver
  // LayoutConfigContext) — acá con flechas arriba/abajo en vez de
  // arrastre, porque en una pantalla chica arrastrar es incómodo.
  const { navOrder, canEdit, setNavOrder } = useLayoutConfigContext();
  const orderedNavItems = reorderByKeys(SIDEBAR_NAV_ITEMS, navOrder);
  const tabs = canEdit ? [...NAV_ITEMS, { key: 'menu', label: 'Menú', icon: ArrowUpDown }] : NAV_ITEMS;
  const moveNavItem = (itemKey, direction) => {
    const groupKey = orderedNavItems.find((i) => i.key === itemKey)?.group;
    const groupIndices = orderedNavItems.reduce((acc, i, idx) => { if (i.group === groupKey) acc.push(idx); return acc; }, []);
    const posInGroup = groupIndices.findIndex((idx) => orderedNavItems[idx].key === itemKey);
    const swapPos = direction === 'up' ? posInGroup - 1 : posInGroup + 1;
    if (swapPos < 0 || swapPos >= groupIndices.length) return;
    const idxA = groupIndices[posInGroup];
    const idxB = groupIndices[swapPos];
    const newOrder = [...orderedNavItems];
    [newOrder[idxA], newOrder[idxB]] = [newOrder[idxB], newOrder[idxA]];
    setNavOrder(newOrder.map((i) => i.key));
  };

  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [geoMigrated, setGeoMigrated] = useState(true);
  const [sessionsDebug, setSessionsDebug] = useState(null);
  const [revokingId, setRevokingId] = useState(null);
  const [revokingAll, setRevokingAll] = useState(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    setPreferences(getProfilePreferences(user?.username));
    setAvatarPreview(user?.avatar || null);
    setNewAvatarBase64(null);
  }, [user?.username, user?.avatar]);

  const updatePreference = (key, value) => {
    setPreferences((prev) => {
      const next = { ...prev, [key]: value };
      saveProfilePreferences(user?.username, next);
      return next;
    });
  };

  // Un color personalizado toca 2 campos a la vez (accent + customColor) —
  // updatePreference solo maneja uno, por eso este setter combinado.
  const applyCustomColor = (hex) => {
    setPreferences((prev) => {
      const next = { ...prev, accent: 'custom', customColor: hex };
      saveProfilePreferences(user?.username, next);
      return next;
    });
  };

  const [hexDraft, setHexDraft] = useState(preferences.customColor || '#5865F2');
  useEffect(() => {
    setHexDraft(preferences.customColor || '#5865F2');
  }, [preferences.customColor]);

  const handleHexDraft = (value) => {
    const clean = value.startsWith('#') ? value : `#${value}`;
    setHexDraft(clean);
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) applyCustomColor(clean);
  };

  const profileAccent = getProfileAccent(preferences);
  const bannerClass = isCustomAccent(preferences) ? 'accent-banner' : `bg-gradient-to-r ${profileAccent.avatarSoft}`;
  const accentStyle = getAccentStyleVars(preferences);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/known-accounts');
        const data = await res.json();
        if (!cancelled && res.ok) {
          setKnownAccounts(data.accounts || []);
        }
      } catch {
        // Sin conexión o error de red: simplemente no se muestra la lista,
        // no es un error que deba interrumpir el resto del Perfil.
      }
    })();
    return () => { cancelled = true; };
  }, [user?.username]);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await fetch('/api/auth/sessions');
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSessions(data.sessions || []);
        setGeoMigrated(data.geoMigrated !== false);
        setSessionsDebug(data.debug || null);
      } else {
        // Error duro (ej. Supabase no configurado en este entorno): sin
        // esto, Soporte veía exactamente lo mismo que "sin sesiones
        // todavía" — ningún indicio de que en realidad reventó una
        // excepción del lado del servidor, no que la tabla esté vacía.
        setSessionsDebug({ etapa: `error HTTP ${res.status}`, error: data.error || 'sin mensaje' });
      }
    } catch {
      // Sin conexión: se deja lo que ya había cargado.
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions, user?.username]);

  const handleRevokeSession = useCallback(async (id) => {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cerrar esa sesión.');
      setSessions((prev) => prev.filter((s) => s.id !== id));
      showToast('Sesión cerrada.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRevokingId(null);
    }
  }, [showToast]);

  const handleRevokeOthers = useCallback(async () => {
    setRevokingAll(true);
    try {
      const res = await fetch('/api/auth/sessions', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudieron cerrar las otras sesiones.');
      setSessions((prev) => prev.filter((s) => s.actual));
      showToast('Se cerraron las demás sesiones.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRevokingAll(false);
    }
  }, [showToast]);

  const otherSessionsCount = useMemo(() => sessions.filter((s) => !s.actual).length, [sessions]);

  const handleSwitchAccount = useCallback(async (account) => {
    setSwitchingUsername(account.username);
    try {
      if (account.canSwitchInstantly) {
        const res = await fetch('/api/auth/switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: account.username }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.requiresPassword) {
            localStorage.setItem('noatum_pending_switch_username', account.username);
            await onLogout?.();
            return;
          }
          throw new Error(data.error || 'No se pudo cambiar de usuario.');
        }
        onUpdateUser(data.user);
        showToast(`Sesión cambiada a ${data.user.name}.`, 'success');
      } else {
        localStorage.setItem('noatum_pending_switch_username', account.username);
        await onLogout?.();
      }
    } catch (err) {
      showToast(err.message || 'No se pudo cambiar de usuario.', 'error');
    } finally {
      setSwitchingUsername(null);
    }
  }, [onLogout, onUpdateUser, showToast]);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 3 * 1024 * 1024) {
      setError('La imagen es demasiado grande. El límite es de 3MB.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setAvatarPreview(reader.result);
      setNewAvatarBase64(reader.result);
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setAvatarPreview(null);
    setNewAvatarBase64(''); // Empty string tells server to delete avatar
    setError('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    if (newPassword && newPassword !== confirmPassword) {
      setError('Las nuevas contraseñas no coinciden.');
      setLoading(false);
      return;
    }

    if (newPassword && newPassword.length < 4) {
      setError('La nueva contraseña debe tener al menos 4 caracteres.');
      setLoading(false);
      return;
    }

    try {
      const response = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: user.username,
          currentPassword,
          newPassword: newPassword || undefined,
          avatar: newAvatarBase64 !== null ? newAvatarBase64 : undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error al actualizar el perfil');
      }

      onUpdateUser(data.user);
      showToast('Perfil actualizado correctamente.', 'success');

      // Clear password fields
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNewAvatarBase64(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const getRoleBadgeColor = (role) => {
    switch (role?.toLowerCase()) {
      case 'admin':
        return 'bg-red-500/10 text-red-500 border-red-500/20';
      case 'preservacion':
        return 'bg-violet-500/10 text-violet-500 border-violet-500/20';
      case 'operador_grua':
        return 'bg-amber-500/10 text-amber-500 border-amber-500/20';
      case 'soporte':
        return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
      default:
        return 'bg-blue-500/10 text-blue-500 border-blue-500/20';
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-2 animate-fade-in font-sans">
      {/* Page Header */}
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          Mi Perfil
        </h2>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Gestiona tus credenciales y personaliza tu cuenta
        </p>
      </div>

      {/* Tabs mobile: fila de burbujas de ícono (SIEMPRE entran todas en
          una sola línea, sin scroll ni corte — "flex-1" reparte el ancho
          disponible entre ellas en vez de dejarlas a su ancho natural) más
          el nombre completo de la pestaña activa arriba, que hace un
          crossfade propio cada vez que cambia (misma animación que ya usan
          los paneles de abajo, tab-transition-panel). Antes era o una fila
          que había que deslizar hacia el costado (con pestañas cortadas
          fuera de la pantalla) o una grilla de botones con texto — esto no
          esconde nada ni necesita texto adentro de cada botón para caber. */}
      <div className="space-y-2.5 md:hidden">
        <p key={activeTab} className="tab-transition-panel px-1 text-[11px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
          {tabs.find((t) => t.key === activeTab)?.label}
        </p>
        <div className="flex items-center gap-1.5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-1.5 shadow-lg">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                aria-label={tab.label}
                title={tab.label}
                className={`relative flex h-11 flex-1 items-center justify-center rounded-xl transition-all duration-300 cursor-pointer ${active ? 'scale-[1.04] bg-blue-500 text-white shadow-md shadow-blue-500/35' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-950'}`}
              >
                <Icon size={18} strokeWidth={active ? 2.25 : 1.85} />
                {tab.key === 'sesiones' && otherSessionsCount > 0 && (
                  <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[9px] font-black text-white ring-2 ring-white dark:ring-slate-900">
                    {otherSessionsCount + 1}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[220px_1fr] md:items-start">
        {/* Nav vertical estilo Discord — categorías de configuración, no
            una tarjeta de avatar fija (el avatar vive dentro de "Mi
            cuenta", como en la pantalla de ajustes real de Discord). */}
        <nav className="hidden md:block md:sticky md:top-4 space-y-0.5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-2 shadow-lg">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer ${active ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 hover:text-slate-800 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'}`}
              >
                <Icon size={16} className={active ? 'text-blue-500' : ''} />
                {tab.label}
                {tab.key === 'sesiones' && otherSessionsCount > 0 && (
                  <span className="ml-auto grid h-4 min-w-4 place-items-center rounded-full bg-blue-500 px-1 text-[9px] font-black text-white">
                    {otherSessionsCount + 1}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-6">
          {activeTab === 'seguridad' && (
            <div className="tab-transition-panel space-y-6">
              {/* Tarjeta de identidad estilo Discord: banner de color +
                  avatar superpuesto abajo-izquierda + nombre/tag al lado. */}
              <div data-tour="perfil-header" className="overflow-hidden rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 shadow-lg">
                <div style={accentStyle} className={`h-24 sm:h-28 ${bannerClass}`} />
                <div className="px-5 pb-5 sm:px-6">
                  <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="-mt-12 flex items-end gap-4 sm:-mt-14">
                      <div className="group relative h-24 w-24 shrink-0 sm:h-28 sm:w-28">
                        <AvatarImg
                          src={avatarPreview}
                          alt={user?.name}
                          className="h-full w-full rounded-full border-4 border-white dark:border-slate-900 object-cover shadow-md transition group-hover:brightness-75"
                          fallback={
                            <div
                              style={accentStyle}
                              className={`flex h-full w-full items-center justify-center rounded-full border-4 border-white dark:border-slate-900 text-3xl font-black shadow-md ${getInitialsAvatarClass(preferences)}`}
                            >
                              {String(user?.name || 'U').slice(0, 1).toUpperCase()}
                            </div>
                          }
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-slate-950/65 opacity-0 transition-opacity duration-150 group-hover:opacity-100 cursor-pointer text-white"
                          title="Cambiar foto de perfil"
                        >
                          <Camera size={20} />
                        </button>
                        <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
                      </div>
                      <div className="min-w-0 pb-1 sm:pb-2">
                        <h3 className="truncate text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">{user?.name}</h3>
                        <p className="truncate text-xs font-mono text-slate-500 dark:text-slate-400">@{user?.username}</p>
                      </div>
                    </div>
                    <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                      <span className={`rounded-full border-2 px-3 py-1 text-[10px] font-extrabold uppercase tracking-widest ${getRoleBadgeColor(user?.role)}`}>
                        {roleLabel(user?.role)}
                      </span>
                      {avatarPreview && (
                        <button
                          type="button"
                          onClick={handleRemoveAvatar}
                          title="Quitar foto"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-red-500/20 bg-red-500/5 text-red-600 dark:text-red-400 transition hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onLogout?.()}
                        className="flex h-8 items-center gap-1.5 rounded-lg border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 text-xs font-bold text-slate-600 dark:text-slate-300 transition hover:border-red-500/30 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <LogOut size={13} />
                        <span>Cerrar sesión</span>
                      </button>
                    </div>
                  </div>

                  {preferences.signature && (
                    <div className="mt-4 flex items-start gap-2 rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                      <BadgeCheck size={14} className="mt-0.5 shrink-0 text-blue-500" />
                      <p className="text-[11px] font-semibold leading-relaxed text-slate-600 dark:text-slate-300">{preferences.signature}</p>
                    </div>
                  )}
                </div>
              </div>

              <AccesoTemporalCard user={user} showToast={showToast} />

              {(user?.role === ROLES.SOPORTE || user?.baseRole === ROLES.SOPORTE) && (
                <MantenimientoCard showToast={showToast} />
              )}

              {onStartTour && (
                <button
                  type="button"
                  onClick={onStartTour}
                  className="flex w-full items-center gap-3.5 rounded-3xl border border-slate-200/70 dark:border-slate-800/70 bg-white dark:bg-slate-900/80 p-4 text-left shadow-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400/25 to-emerald-500/10 ring-1 ring-inset ring-emerald-500/25">
                    <Compass size={19} className="text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">Ver tutorial de nuevo</p>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Un repaso rápido por toda la app, sección por sección.</p>
                  </div>
                </button>
              )}

              <form
                onSubmit={handleSave}
                className="rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 sm:p-8 shadow-lg space-y-6"
              >
                <div className="flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <Key className="text-blue-500" size={20} />
                  <h3 className="text-md font-extrabold text-slate-900 dark:text-white">
                    Seguridad y Credenciales
                  </h3>
                </div>

                {error && (
                  <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-500 dark:text-red-400 font-bold">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block">
                      <span className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Contraseña Actual
                      </span>
                      <div className="group relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 size-4.5 -translate-y-1/2 text-slate-400 dark:text-slate-550 transition group-focus-within:text-blue-500" />
                        <input
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Requerido solo para cambiar contraseña"
                          className="h-10 w-full rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 text-xs text-slate-900 dark:text-white outline-none transition focus:border-blue-500/60 focus:ring-4 focus:ring-blue-500/10 placeholder:text-slate-400 dark:placeholder:text-slate-600"
                        />
                      </div>
                    </label>
                  </div>

                  <div>
                    <label className="block">
                      <span className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Nueva Contraseña
                      </span>
                      <div className="group relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 size-4.5 -translate-y-1/2 text-slate-400 dark:text-slate-550 transition group-focus-within:text-blue-500" />
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Mínimo 4 caracteres"
                          className="h-10 w-full rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 text-xs text-slate-900 dark:text-white outline-none transition focus:border-blue-500/60 focus:ring-4 focus:ring-blue-500/10 placeholder:text-slate-400 dark:placeholder:text-slate-600"
                        />
                      </div>
                    </label>
                  </div>

                  <div>
                    <label className="block">
                      <span className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Confirmar Contraseña
                      </span>
                      <div className="group relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 size-4.5 -translate-y-1/2 text-slate-400 dark:text-slate-550 transition group-focus-within:text-blue-500" />
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repite la contraseña"
                          className="h-10 w-full rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 text-xs text-slate-900 dark:text-white outline-none transition focus:border-blue-500/60 focus:ring-4 focus:ring-blue-500/10 placeholder:text-slate-400 dark:placeholder:text-slate-600"
                        />
                      </div>
                    </label>
                  </div>
                </div>

                <div className="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="submit"
                    disabled={loading || (newAvatarBase64 === null && !newPassword)}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-md shadow-blue-550/20 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 transition cursor-pointer"
                  >
                    <Save size={16} />
                    <span>{loading ? 'Guardando...' : 'Guardar Cambios'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'personalizacion' && (
            <div className="tab-transition-panel rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 sm:p-8 shadow-lg space-y-6">
              <div className="flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-4">
                <Palette className="text-violet-500" size={20} />
                <div>
                  <h3 className="text-md font-extrabold text-slate-900 dark:text-white">Personalización del Perfil</h3>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Se aplica al avatar, sidebar y header cuando no usas foto</p>
                </div>
              </div>

              <div className="space-y-5">
                <div>
                  <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Color de identificación</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {Object.entries(ACCENT_OPTIONS).map(([key, option]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => updatePreference('accent', key)}
                        className={`flex items-center gap-2 rounded-xl border-2 p-3 text-left transition cursor-pointer ${preferences.accent === key ? 'border-blue-500 bg-blue-500/5' : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'}`}
                      >
                        <span className={`h-8 w-8 rounded-full border-2 bg-gradient-to-br ${option.avatarSoft}`} />
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">{option.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Paleta extendida estilo Discord: acceso de un clic a un
                    espectro curado, más un picker nativo + hex para
                    literalmente cualquier color. */}
                <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                  <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Paleta de colores</p>
                  <div className="grid grid-cols-6 gap-2 sm:grid-cols-10">
                    {PALETTE_COLORS.map((hex) => {
                      const active = isCustomAccent(preferences) && preferences.customColor?.toLowerCase() === hex.toLowerCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          title={hex}
                          onClick={() => applyCustomColor(hex)}
                          style={{ backgroundColor: hex }}
                          className={`aspect-square rounded-full border-2 transition cursor-pointer hover:scale-110 ${active ? 'border-slate-900 dark:border-white ring-2 ring-offset-2 ring-slate-900 dark:ring-white ring-offset-white dark:ring-offset-slate-950 scale-110' : 'border-white/60 dark:border-black/30'}`}
                        />
                      );
                    })}
                  </div>

                  <div className="mt-4 flex items-center gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                    <label className="relative h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-full border-2 border-slate-300 dark:border-slate-700 shadow-inner" title="Elegir cualquier color">
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(hexDraft) ? hexDraft : '#5865F2'}
                        onChange={(e) => applyCustomColor(e.target.value)}
                        className="absolute -inset-2 h-[calc(100%+16px)] w-[calc(100%+16px)] cursor-pointer border-0 p-0"
                      />
                    </label>
                    <div className="min-w-0 flex-1">
                      <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Color personalizado (cualquier hex)</span>
                      <div className="group relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400 dark:text-slate-550">#</span>
                        <input
                          type="text"
                          maxLength={7}
                          value={hexDraft.replace('#', '')}
                          onChange={(e) => handleHexDraft(e.target.value)}
                          placeholder="5865F2"
                          className="h-9 w-full rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-6 pr-3 text-xs font-mono font-bold uppercase text-slate-900 dark:text-white outline-none transition focus:border-blue-500/60 placeholder:text-slate-400 dark:placeholder:text-slate-600"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Avatar sin foto</span>
                    <select
                      value={preferences.avatarStyle}
                      onChange={(e) => updatePreference('avatarStyle', e.target.value)}
                      className="h-10 w-full rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500/60"
                    >
                      <option value="solid">Inicial corporativa</option>
                      <option value="gradient">Inicial premium</option>
                    </select>
                  </label>

                  <div className="block">
                    <span className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Menú lateral al abrir</span>
                    <button
                      type="button"
                      onClick={toggleCollapseSidebarByDefault}
                      title="Se aplica la próxima vez que abras la app en este dispositivo"
                      className="flex h-10 w-full items-center justify-between rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold text-slate-900 dark:text-white outline-none transition hover:border-blue-500/40 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <PanelLeftClose size={14} className="text-slate-400" />
                        {collapseSidebarByDefault ? 'Colapsado' : 'Expandido'}
                      </span>
                      <ToggleSwitch checked={collapseSidebarByDefault} />
                    </button>
                  </div>
                </div>

                <label className="block">
                  <span className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Tamaño de celda en tablas</span>
                  <select
                    value={cellDensity}
                    onChange={(e) => updateCellDensity(e.target.value)}
                    className="h-10 w-full rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500/60 sm:w-1/2"
                  >
                    <option value="compact">Celdas Chicas</option>
                    <option value="standard">Celdas Medianas</option>
                    <option value="relaxed">Celdas Grandes</option>
                  </select>
                </label>

                <label className="block">
                  <span className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Firma interna corta</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={preferences.signature}
                    onChange={(e) => updatePreference('signature', e.target.value)}
                    placeholder="Ej: Revisión documental y control de evidencias"
                    className="h-10 w-full rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500/60 placeholder:text-slate-400 dark:placeholder:text-slate-600"
                  />
                </label>

                {isPushSupported() && (
                  <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                    <button
                      type="button"
                      onClick={handleTogglePush}
                      disabled={pushBusy}
                      className="flex w-full items-center justify-between gap-3 text-left cursor-pointer disabled:cursor-wait"
                    >
                      <span className="flex items-start gap-2.5">
                        {pushBusy ? (
                          <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin text-slate-400" />
                        ) : pushActivo ? (
                          <Bell size={16} className="mt-0.5 shrink-0 text-blue-500" />
                        ) : (
                          <BellOff size={16} className="mt-0.5 shrink-0 text-slate-400" />
                        )}
                        <span>
                          <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Avisos push</span>
                          <span className="mt-0.5 block text-[11px] font-semibold leading-relaxed text-slate-500 dark:text-slate-400">
                            {pushActivo ? 'Activados: te avisamos de guías nuevas, solicitudes de Soporte y más.' : 'Activalos para recibir avisos aunque no tengas la app abierta.'}
                          </span>
                        </span>
                      </span>
                      <ToggleSwitch checked={pushActivo} />
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-4">
                  <div>
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Restablecer personalización</span>
                    <span className="mt-0.5 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">Vuelve el color, el avatar y la firma a los valores por defecto.</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetPreferences}
                    className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 text-xs font-bold text-slate-600 dark:text-slate-300 transition hover:border-red-500/30 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    <span>Restablecer</span>
                  </button>
                </div>

                <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    <SlidersHorizontal size={15} className="text-violet-500" />
                    Vista previa ERP
                  </div>
                  <div className="overflow-hidden rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <div style={accentStyle} className={`h-14 ${bannerClass}`} />
                    <div className="flex items-center gap-3 p-3 pt-0">
                      <div className="-mt-6 shrink-0 rounded-full border-4 border-white dark:border-slate-900">
                        <AvatarImg
                          src={avatarPreview}
                          alt={user?.name}
                          className="h-12 w-12 rounded-full object-cover"
                          fallback={
                            <span
                              style={accentStyle}
                              className={`grid h-12 w-12 place-items-center rounded-full text-sm font-black ${getInitialsAvatarClass(preferences)}`}
                            >
                              {String(user?.name || 'U').slice(0, 1).toUpperCase()}
                            </span>
                          }
                        />
                      </div>
                      <div className="min-w-0 pt-1">
                        <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">{user?.name}</p>
                        <p className="truncate text-xs font-mono text-slate-500 dark:text-slate-400">{preferences.signature || '@' + user?.username}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'sesiones' && (
            <div className="tab-transition-panel rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 sm:p-8 shadow-lg space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-2.5">
                  <Monitor className="text-blue-500" size={20} />
                  <div>
                    <h3 className="text-md font-extrabold text-slate-900 dark:text-white">Sesiones activas</h3>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Dónde está iniciada tu cuenta ahora mismo</p>
                  </div>
                </div>
                {otherSessionsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleRevokeOthers}
                    disabled={revokingAll}
                    className="flex items-center gap-1.5 rounded-lg border-2 border-red-500/20 bg-red-500/5 px-3 py-1.5 text-xs font-bold text-red-600 dark:text-red-400 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                  >
                    {revokingAll ? <Loader2 size={14} className="animate-spin" /> : <ShieldOff size={14} />}
                    <span>Cerrar las demás sesiones</span>
                  </button>
                )}
              </div>

              {!geoMigrated && !sessionsLoading && sessions.length > 0 && user?.baseRole === ROLES.SOPORTE && (
                <div className="rounded-xl border-2 border-dashed border-amber-400/40 bg-amber-50/60 dark:bg-amber-500/10 p-3.5 text-[11px] font-semibold leading-relaxed text-amber-800 dark:text-amber-300">
                  Falta correr en Supabase las migraciones de ubicación/institución de sesiones
                  (<code className="rounded bg-amber-500/15 px-1 py-0.5 font-mono">2026_sesiones_activas_geo.sql</code> y{' '}
                  <code className="rounded bg-amber-500/15 px-1 py-0.5 font-mono">2026_sesiones_activas_isp.sql</code>) — hasta entonces cada
                  sesión solo muestra dispositivo, IP y hora, sin ciudad/país ni institución. Solo Soporte ve este aviso.
                </div>
              )}

              {/* Diagnóstico de "no aparece ninguna sesión" — antes esto se
                  veía IDÉNTICO a una cuenta nueva sin sesiones todavía, sin
                  ninguna pista de si el problema es la tabla, un permiso,
                  o que el insert del login está fallando en silencio.
                  Solo Soporte ve el detalle técnico real. */}
              {sessionsDebug && !sessionsLoading && user?.baseRole === ROLES.SOPORTE && (
                <div className="rounded-xl border-2 border-dashed border-rose-400/40 bg-rose-50/60 dark:bg-rose-500/10 p-3.5 text-[11px] font-semibold leading-relaxed text-rose-800 dark:text-rose-300">
                  <p className="font-extrabold">No se pudo leer ninguna sesión — detalle técnico (solo Soporte):</p>
                  <p className="mt-1">Etapa: {sessionsDebug.etapa}</p>
                  {sessionsDebug.error && <p>Error: <code className="rounded bg-rose-500/15 px-1 py-0.5 font-mono">{sessionsDebug.error}</code></p>}
                  {typeof sessionsDebug.totalFilasEnTabla === 'number' && (
                    <p>
                      Filas totales en <code className="rounded bg-rose-500/15 px-1 py-0.5 font-mono">sesiones_activas</code> (de cualquier cuenta): {sessionsDebug.totalFilasEnTabla}
                      {sessionsDebug.totalFilasEnTabla === 0 && ' — nadie tiene una fila registrada todavía, el problema está en el login (createSignedSession), no en esta cuenta puntual.'}
                    </p>
                  )}
                </div>
              )}

              {sessionsLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs font-bold text-slate-500 dark:text-slate-400">
                  <Loader2 size={16} className="animate-spin" />
                  Cargando sesiones...
                </div>
              ) : sessions.length > 0 ? (
                <div className="space-y-2">
                  {sessions.map((s) => {
                    const isMobileDevice = /android|ios/i.test(s.dispositivo || '');
                    const DeviceIcon = isMobileDevice ? Smartphone : Monitor;
                    const revoking = revokingId === s.id;
                    return (
                      <div
                        key={s.id}
                        className={`flex flex-col gap-3 rounded-xl border-2 p-3.5 sm:flex-row sm:items-center sm:justify-between ${s.actual ? 'border-blue-500/30 bg-blue-500/5' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'}`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${s.actual ? 'bg-blue-500/10 text-blue-600 dark:text-blue-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}`}>
                            <DeviceIcon size={18} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{s.dispositivo}</p>
                              {s.actual && (
                                <span className="shrink-0 rounded-full bg-blue-500 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-white">Este dispositivo</span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              <span className="flex items-center gap-1" title="Última actividad"><Clock size={11} />{timeAgo(s.lastActiveAt)}</span>
                              {s.createdAt && (
                                <span className="flex items-center gap-1" title="Cuándo inició sesión"><CalendarClock size={11} />Inició: {formatFechaHoraChile(s.createdAt)}</span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {s.ip && (
                                <span className="flex items-center gap-1" title="Ubicación aproximada">
                                  <MapPin size={11} />
                                  {s.ip}
                                  {[s.ciudad, s.pais].filter(Boolean).length > 0 && ` · ${s.bandera ? `${s.bandera} ` : ''}${[s.ciudad, s.pais].filter(Boolean).join(', ')}`}
                                </span>
                              )}
                              {s.institucion && (
                                <span className="flex items-center gap-1" title="Institución / proveedor de internet"><Building2 size={11} />{s.institucion}</span>
                              )}
                            </div>
                          </div>
                        </div>
                        {!s.actual && (
                          <button
                            type="button"
                            onClick={() => handleRevokeSession(s.id)}
                            disabled={revoking}
                            className="flex shrink-0 items-center gap-1.5 self-end rounded-lg border-2 border-red-500/20 bg-red-500/5 px-3 py-1.5 text-xs font-bold text-red-600 dark:text-red-400 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer sm:self-auto"
                          >
                            {revoking ? <Loader2 size={13} className="animate-spin" /> : <ShieldX size={13} />}
                            <span>Cerrar sesión</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                  No hay sesiones registradas todavía.
                </div>
              )}
            </div>
          )}

          {activeTab === 'cuentas' && (
            <div className="tab-transition-panel rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 sm:p-8 shadow-lg space-y-4">
              <div className="flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-4">
                <Users className="text-blue-500" size={20} />
                <h3 className="text-md font-extrabold text-slate-900 dark:text-white">Cambiar de usuario</h3>
              </div>
              {knownAccounts.length > 0 ? knownAccounts.map((account) => {
                const isSwitching = switchingUsername === account.username;
                return (
                  <button
                    key={account.username}
                    type="button"
                    onClick={() => handleSwitchAccount(account)}
                    disabled={isSwitching}
                    className="flex w-full items-center gap-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-left transition hover:border-blue-500/40 hover:bg-blue-500/5 disabled:cursor-wait disabled:opacity-60 cursor-pointer"
                  >
                    <AvatarImg
                      src={account.avatar}
                      alt={account.name}
                      className="h-10 w-10 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-700 object-cover"
                      fallback={
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-slate-300 dark:border-slate-700 bg-blue-100 dark:bg-blue-950/40 text-sm font-black text-blue-700 dark:text-blue-300">
                          {String(account.name || 'U').slice(0, 1).toUpperCase()}
                        </div>
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{account.name}</p>
                      <p className="truncate text-xs font-mono text-slate-500 dark:text-slate-400">@{account.username}</p>
                    </div>
                    <span className={`shrink-0 rounded-full border-2 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest ${getRoleBadgeColor(account.role)}`}>
                      {roleLabel(account.role)}
                    </span>
                    <span className="shrink-0 flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                      {isSwitching ? <Loader2 size={15} className="animate-spin" /> : account.canSwitchInstantly ? <Users size={15} /> : <LogIn size={15} />}
                      {account.canSwitchInstantly ? 'Cambiar' : 'Iniciar sesión'}
                    </span>
                  </button>
                );
              }) : (
                <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                  No hay otras cuentas guardadas en este dispositivo.
                </div>
              )}
            </div>
          )}

          {activeTab === 'menu' && canEdit && (
            <div className="tab-transition-panel rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 sm:p-8 shadow-lg space-y-5">
              <div className="flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-4">
                <ArrowUpDown className="text-blue-500" size={20} />
                <div>
                  <h3 className="text-md font-extrabold text-slate-900 dark:text-white">Orden del menú</h3>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Se aplica para todo el equipo, en cualquier dispositivo</p>
                </div>
              </div>

              {GROUPS.map((g) => {
                const groupItems = orderedNavItems.filter((i) => i.group === g.key);
                if (groupItems.length === 0) return null;
                return (
                  <div key={g.key} className="space-y-1.5">
                    <p className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-450">{g.label}</p>
                    {groupItems.map((item, idx) => {
                      const Icon = item.icon;
                      return (
                        <div key={item.key} className="flex items-center gap-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5">
                          <Icon size={16} className="shrink-0 text-slate-450" />
                          <span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800 dark:text-slate-200">{item.label}</span>
                          <button
                            type="button"
                            onClick={() => moveNavItem(item.key, 'up')}
                            disabled={idx === 0}
                            aria-label={`Mover ${item.label} arriba`}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 disabled:opacity-30 enabled:hover:bg-slate-100 dark:enabled:hover:bg-slate-900 enabled:cursor-pointer"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveNavItem(item.key, 'down')}
                            disabled={idx === groupItems.length - 1}
                            aria-label={`Mover ${item.label} abajo`}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 disabled:opacity-30 enabled:hover:bg-slate-100 dark:enabled:hover:bg-slate-900 enabled:cursor-pointer"
                          >
                            <ArrowDown size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
