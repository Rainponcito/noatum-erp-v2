"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, Reorder, useDragControls } from "framer-motion";
import { MoreHorizontal, Plus, User, X, FileUp, AlertTriangle, GripVertical, Pencil, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "@/components/Sidebar";
import { canAccessModule } from "@/lib/permissions";
import { useQuickActionContext } from "@/components/ui/QuickActionContext";
import { useLayoutConfigContext } from "@/lib/context/LayoutConfigContext";
import { reorderByKeys } from "@/lib/layoutOrder";

const LONG_PRESS_MS = 480;
const MOVE_CANCEL_PX = 10;

// Vibración corta al abrir el menú de acciones rápidas o togglear la IA —
// mismo haptic feedback que da un ícono nativo de iOS/Android al
// mantenerlo presionado. navigator.vibrate no existe en iOS Safari (solo
// Android/Chrome), por eso siempre queda detrás de un chequeo opcional:
// nunca rompe nada donde no está disponible, solo no vibra ahí.
const vibrate = (ms: number) => {
  if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(ms);
};

const PROFILE_ITEM = { key: "profile", label: "Perfil y columnas", icon: User };

// Fila de un módulo mientras se está ordenando la hoja "Más módulos" —
// mismo patrón que NavItemRow en Sidebar.jsx (agarradera propia con
// dragListener={false} + dragControls, para que arrastrar solo funcione
// desde ahí y un tap en el resto de la fila no navegue mientras se edita).
function MoreOrderRow({ item }: { item: { key: string; label: string; icon: typeof User } }) {
  const controls = useDragControls();
  const Icon = item.icon;
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="flex w-full items-center gap-2.5 rounded-2xl border border-slate-800 bg-slate-950/50 p-3 text-slate-300 select-none"
    >
      <span
        onPointerDown={(e) => controls.start(e)}
        className="flex h-8 w-8 shrink-0 cursor-grab items-center justify-center rounded-lg text-slate-500 active:cursor-grabbing touch-none"
      >
        <GripVertical size={16} />
      </span>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-800">
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1 truncate text-xs font-semibold">{item.label}</span>
    </Reorder.Item>
  );
}

// Etiqueta/ícono a mostrar en la hoja "Más" para secciones que casi nunca
// están montadas mientras se navega por otra (por eso no se puede leer
// su label/ícono desde quickAction, que solo existe cuando esa vista
// está activa) — el onClick real siempre pasa por pendingKey, así que
// esto es solo la parte visual del badge.
const MORE_QUICK_ACTIONS: Record<string, { label: string; icon: typeof FileUp; tone?: "primary" | "danger" }> = {
  "guias-despacho": { label: "Subir guía", icon: FileUp },
  ejecuciones: { label: "Ver vencidos", icon: AlertTriangle, tone: "danger" },
};

type BottomNavBarProps = {
  className?: string;
  stickyBottom?: boolean;
  activeKey?: string;
  onChange?: (key: string) => void;
  userRole?: string;
  badges?: Record<string, number>;
};

// La navegación móvil se deriva de la misma lista de módulos que usa el
// Sidebar de escritorio (NAV_ITEMS + canAccessModule), así que un rol
// nuevo o un cambio de permisos solo se define una vez. Los primeros
// módulos visibles para el rol van en la fila principal; el resto (más
// "Perfil") queda en la hoja "Más".
export function BottomNavBar({ className, stickyBottom = false, activeKey = "dashboard", onChange, userRole = "operador", badges = {} }: BottomNavBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  // Ordenar la hoja "Más módulos" arrastrando — exclusivo Soporte (mismo
  // gate que "Editar orden del menú" en Sidebar.jsx), cambia el orden
  // para TODO el equipo. Se sale del modo edición cada vez que se cierra
  // la hoja, para no volver a abrirla ya en modo edición sin querer.
  const [editingOrder, setEditingOrder] = useState(false);
  useEffect(() => { if (!moreOpen) setEditingOrder(false); }, [moreOpen]);

  // Acción rápida (ej. "Registrar recepción"): en vez de un FAB flotando
  // sobre la lista, aparece al mantener presionado el ícono de esa misma
  // sección — igual que los accesos directos del Home de iPhone.
  const { quickAction, requestQuickAction } = useQuickActionContext();
  const [popupKey, setPopupKey] = useState<string | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFiredRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = null;
  };

  const handleItemTouchStart = (key: string) => (e: React.TouchEvent) => {
    if (!quickAction || quickAction.key !== key) return;
    longPressFiredRef.current = false;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    clearLongPressTimer();
    longPressTimerRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      vibrate(12);
      setPopupKey(key);
    }, LONG_PRESS_MS);
  };
  const handleItemTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const dx = e.touches[0].clientX - touchStartRef.current.x;
    const dy = e.touches[0].clientY - touchStartRef.current.y;
    if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) clearLongPressTimer();
  };
  const handleItemTouchEnd = () => {
    clearLongPressTimer();
    touchStartRef.current = null;
  };

  // Mismo orden que Soporte configuró (ver LayoutConfigContext) — la
  // franja inferior fija solo LEE ese orden (muy angosta para arrastrar
  // ahí), pero la hoja "Más módulos" sí permite editarlo (ver
  // reorderableItems/handleReorderMore más abajo), a pantalla completa.
  const { navOrder, canEdit, setNavOrder } = useLayoutConfigContext();
  const visibleItems = useMemo(
    () => reorderByKeys(NAV_ITEMS, navOrder).filter((item) => canAccessModule(userRole, item.key)),
    [userRole, navOrder]
  );
  const primaryItems = visibleItems.slice(0, 4);
  const moreItems = [...visibleItems.slice(4), PROFILE_ITEM];
  const isMoreActive = moreItems.some((item) => item.key === activeKey);
  const moreBadgeTotal = moreItems.reduce((sum, item) => sum + (badges[item.key] || 0), 0);
  // "Perfil y columnas" es una tarjeta sintética (no vive en NAV_ITEMS ni
  // en navOrder, ver PROFILE_ITEM) — queda fija al final, no se arrastra.
  const reorderableItems = moreItems.filter((item) => item.key !== "profile");
  const handleReorderMore = (newOrder: typeof reorderableItems) => {
    setNavOrder([...primaryItems, ...newOrder].map((item) => item.key));
  };

  // Píldora activa estilo Instagram: UN solo indicador que se desliza al
  // ícono activo. Antes se calculaba su posición en % sobre el ancho
  // total del <nav>, pero el grid de íconos vive DENTRO del padding
  // (px-2) del nav — la posición "absolute" en cambio se mide desde el
  // borde del padding, no desde donde arranca el contenido. Ese
  // desfase de unos px era invisible en un ícono del medio pero
  // corría la píldora entera en el primer ítem (pegado a la esquina).
  // En vez de perseguir esa matemática, se mide la posición REAL del
  // span que envuelve cada ícono en el DOM — así es imposible que se
  // desalinee, sea cual sea el padding/borde que tenga el contenedor.
  const iconSpanRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const moreSpanRef = useRef<HTMLSpanElement | null>(null);
  const [pillRect, setPillRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

  const measurePill = () => {
    const navEl = navRef.current;
    const targetEl = isMoreActive ? moreSpanRef.current : iconSpanRefs.current[activeKey];
    if (!navEl || !targetEl) { setPillRect(null); return; }
    const navBox = navEl.getBoundingClientRect();
    const elBox = targetEl.getBoundingClientRect();
    setPillRect({ left: elBox.left - navBox.left, top: elBox.top - navBox.top, width: elBox.width, height: elBox.height });
  };

  useEffect(() => {
    measurePill();
    window.addEventListener("resize", measurePill);
    return () => window.removeEventListener("resize", measurePill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, isMoreActive, primaryItems.length, moreItems.length]);

  const navigate = (key: string) => {
    // Un tap que en realidad fue el final de un long-press (el navegador
    // sigue disparando click al soltar el dedo) no debe además navegar —
    // la manija ya se encargó de mostrar el popup.
    if (longPressFiredRef.current) { longPressFiredRef.current = false; return; }
    setPopupKey(null);
    setMoreOpen(false);
    onChange?.(key);
  };

  // Tocar en cualquier otro lado cierra el popup de acción rápida — mismo
  // patrón que ya usa Header.jsx para su menú de usuario.
  const navRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!popupKey) return;
    const handleOutside = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setPopupKey(null);
    };
    document.addEventListener("pointerdown", handleOutside);
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, [popupKey]);

  return (
    <>
      <motion.nav
        ref={navRef}
        initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        role="navigation" aria-label="Navegación principal móvil"
        style={{ gridTemplateColumns: `repeat(${primaryItems.length + 1}, minmax(0, 1fr))` }}
        className={cn(
          "mobile-bottom-nav relative grid items-center border border-slate-700/70 bg-slate-950/92 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 shadow-2xl",
          stickyBottom && "fixed inset-x-2 bottom-2 z-40 mx-auto max-w-lg rounded-2xl",
          className,
        )}
      >
        {pillRect && (
          <motion.div
            className="pointer-events-none absolute z-0 rounded-full bg-slate-700/80"
            initial={false}
            animate={{ left: pillRect.left, top: pillRect.top, width: pillRect.width, height: pillRect.height }}
            transition={{ type: "spring", stiffness: 500, damping: 34 }}
          />
        )}
        {primaryItems.map((item) => {
          const Icon = item.icon;
          const active = activeKey === item.key;
          const hasQuickAction = quickAction?.key === item.key;
          const showPopup = hasQuickAction && popupKey === item.key;
          const badgeCount = badges[item.key] || 0;
          return (
            <div key={item.key} className="relative">
              <AnimatePresence>
                {showPopup && (
                  // Menú en abanico tipo "+" de Google Drive: una pastilla
                  // por acción (no un solo botón), apiladas de abajo hacia
                  // arriba con entrada escalonada, sobre un fondo
                  // oscurecido que dimensiona el resto de la pantalla. Sin
                  // backdrop-blur: un blur a pantalla completa animando su
                  // propia opacidad a la vez que 3-5 pastillas con spring
                  // physics era la causa real de que este menú se sintiera
                  // a los tirones — el oscurecido solo (sin blur) se ve
                  // prácticamente igual y no fuerza recomponer toda la
                  // pantalla en cada frame.
                  <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="fixed inset-0 z-[41]" onClick={() => setPopupKey(null)}
                  >
                    <div className="absolute inset-0 bg-slate-950/55" />
                  </motion.div>
                )}
              </AnimatePresence>
              <AnimatePresence>
                {showPopup && (
                  <div className="absolute bottom-full left-1/2 z-[42] mb-3 flex -translate-x-1/2 flex-col-reverse items-center gap-2">
                    {quickAction!.actions.map((action, i) => {
                      const ActionIcon = action.icon;
                      return (
                        <motion.button
                          key={action.label}
                          type="button"
                          initial={{ opacity: 0, scale: 0.75, y: 10 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.75, y: 10 }}
                          transition={{ type: "spring", damping: 20, stiffness: 340, delay: i * 0.045 }}
                          onClick={() => { setPopupKey(null); action.onClick?.(); }}
                          className="flex items-center gap-2.5 whitespace-nowrap rounded-full border border-slate-700/80 bg-slate-900 py-1.5 pl-1.5 pr-4 shadow-2xl active:scale-95"
                        >
                          <span className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white",
                            action.tone === "danger" ? "bg-rose-600" : action.tone === "success" ? "bg-emerald-600" : "bg-blue-600",
                          )}>
                            {ActionIcon && <ActionIcon size={15} strokeWidth={2.25} />}
                          </span>
                          <span className="text-xs font-bold text-white">{action.label}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </AnimatePresence>
              {/* Estilo Instagram: sin texto debajo, el ítem activo se
                  marca con una píldora de fondo pegada al ícono. La
                  píldora vive fuera de este botón (un solo indicador
                  compartido, ver arriba) — acá solo queda el ícono. */}
              <button type="button" onClick={() => navigate(item.key)}
                onTouchStart={hasQuickAction ? handleItemTouchStart(item.key) : undefined}
                onTouchMove={hasQuickAction ? handleItemTouchMove : undefined}
                onTouchEnd={hasQuickAction ? handleItemTouchEnd : undefined}
                onTouchCancel={hasQuickAction ? handleItemTouchEnd : undefined}
                className="relative z-[42] flex w-full min-h-12 items-center justify-center transition active:scale-90 active:duration-75"
                aria-current={active ? "page" : undefined}>
                <span ref={(el) => { iconSpanRefs.current[item.key] = el; }} className="relative flex h-10 items-center justify-center rounded-full px-4">
                  <Icon size={22} strokeWidth={active ? 2.3 : 1.8} className={cn("relative z-10 transition-colors", active ? "text-white" : "text-slate-400")} />
                  {badgeCount > 0 && (
                    <span className="absolute -right-1 -top-0.5 z-10 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-rose-600 px-[3px] text-[9px] font-extrabold leading-none text-white ring-2 ring-slate-950">
                      {badgeCount > 9 ? "9+" : badgeCount}
                    </span>
                  )}
                </span>
              </button>
            </div>
          );
        })}
        <button type="button" onClick={() => setMoreOpen(true)}
          className="flex min-h-12 items-center justify-center transition active:scale-90 active:duration-75">
          <span ref={moreSpanRef} className="relative flex h-10 items-center justify-center rounded-full px-4">
            <MoreHorizontal size={22} strokeWidth={isMoreActive ? 2.3 : 1.8} className={cn("relative z-10 transition-colors", isMoreActive ? "text-white" : "text-slate-400")} />
            {moreBadgeTotal > 0 && (
              <span className="absolute -right-1 -top-0.5 z-10 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-rose-600 px-[3px] text-[9px] font-extrabold leading-none text-white ring-2 ring-slate-950">
                {moreBadgeTotal > 9 ? "9+" : moreBadgeTotal}
              </span>
            )}
          </span>
        </button>
        {/* El botón de IA ya no vive acá: ahora es un círculo flotante
            arrastrable en toda la pantalla (ver AIFabButton en
            components/ui/AIAssistantWidget.jsx), así que este slot fijo ya
            no hace falta. */}
      </motion.nav>

      <AnimatePresence>
        {moreOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.button aria-label="Cerrar menú" className="absolute inset-0 bg-slate-950/70" onClick={() => setMoreOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            {/* Antes usaba una spring (recalcula la posición con física
                cada frame) para entrar — sobre 10 tarjetas montándose de
                golpe se sentía a los tirones. Un tween simple con
                easing es una sola interpolación por frame, mucho más
                liviano, y para una hoja que sube desde abajo no se nota
                la diferencia de "sensación". */}
            <motion.section initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "tween", duration: 0.22, ease: "easeOut" }}
              drag={editingOrder ? false : "y"} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_e, info) => { if (info.offset.y > 90 || info.velocity.y > 500) setMoreOpen(false); }}
              className="absolute inset-x-0 bottom-0 touch-none rounded-t-3xl border-t border-slate-700 bg-slate-900 p-4 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl">
              <div className="mb-2 flex justify-center"><div className="h-1.5 w-10 rounded-full bg-slate-700" /></div>
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="min-w-0"><p className="text-sm font-semibold text-white">Más módulos</p><p className="text-xs text-slate-400">Accede a funciones secundarias</p></div>
                <div className="flex shrink-0 items-center gap-2">
                  {/* Ordenar por arrastre: exclusivo Soporte, mismo botón
                      que "Editar orden del menú" del Sidebar de
                      escritorio pero acá adentro de la hoja, con espacio
                      de sobra para arrastrar cómodo con el dedo. */}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEditingOrder((v) => !v)}
                      className={cn(
                        "flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[10px] font-extrabold uppercase tracking-wide",
                        editingOrder ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-400" : "border-slate-700 text-slate-400"
                      )}
                    >
                      {editingOrder ? <Check size={13} /> : <Pencil size={13} />}
                      {editingOrder ? "Listo" : "Ordenar"}
                    </button>
                  )}
                  <button onClick={() => setMoreOpen(false)} className="rounded-xl border border-slate-700 p-2 text-slate-400"><X size={18} /></button>
                </div>
              </div>
              <div className="max-h-[60vh] overflow-y-auto pr-0.5">
                {editingOrder ? (
                  <>
                    <Reorder.Group as="div" axis="y" values={reorderableItems} onReorder={handleReorderMore} className="space-y-2">
                      {reorderableItems.map((item) => (
                        <MoreOrderRow key={item.key} item={item} />
                      ))}
                    </Reorder.Group>
                    <div className="mt-2 flex items-center gap-2.5 rounded-2xl border border-dashed border-slate-800 bg-slate-950/30 p-3 text-slate-500">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-800/60"><User size={18} /></span>
                      <span className="min-w-0 flex-1 text-xs font-semibold">Perfil y columnas</span>
                      <span className="text-[9px] font-bold uppercase text-slate-600">Fijo</span>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {moreItems.map((item) => { const Icon = item.icon; const active = activeKey === item.key; const itemQuickAction = MORE_QUICK_ACTIONS[item.key] || null; const itemBadge = badges[item.key] || 0; return (
                      <button key={item.key} onClick={() => navigate(item.key)} className={cn("flex items-center gap-2.5 rounded-2xl border p-3 text-left transition active:scale-[0.96] active:duration-75 min-h-[44px]", active ? "border-blue-500/50 bg-blue-500/10 text-blue-300" : "border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700")}>
                        <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-800">
                          <Icon size={18} />
                          {itemBadge > 0 && (
                            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold leading-none text-white ring-2 ring-slate-900">
                              {itemBadge > 9 ? "9+" : itemBadge}
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1 text-xs font-semibold">{item.label}</span>
                        {/* Módulos fuera de la fila principal (ej. Guías a
                            chequear, Centro de Preservación) no tienen espacio
                            para el gesto de mantener presionado — acá la
                            acción rápida va directo como un "+" en línea, al
                            final de la fila (no flotando sobre el borde de la
                            tarjeta, que se veía roto contra la esquina
                            redondeada). Como esa vista casi nunca está montada
                            todavía, el "+" pide la acción (pendingKey) y
                            navega; la vista de destino la dispara sola en
                            cuanto monta. */}
                        {itemQuickAction && (
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => { e.stopPropagation(); setMoreOpen(false); requestQuickAction(item.key); navigate(item.key); }}
                            aria-label={itemQuickAction.label}
                            className={cn(
                              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white active:scale-90 transition-transform",
                              itemQuickAction.tone === "danger" ? "bg-rose-600" : "bg-blue-600",
                            )}
                          >
                            <Plus size={14} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    )})}
                  </div>
                )}
              </div>
            </motion.section>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

export default BottomNavBar;
