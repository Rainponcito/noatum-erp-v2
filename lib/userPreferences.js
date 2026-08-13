export const PROFILE_PREFS_EVENT = 'noatum-profile-preferences-updated';

export const DEFAULT_PROFILE_PREFERENCES = {
  accent: 'blue',
  customColor: null,
  avatarStyle: 'solid',
  density: 'comfortable',
  signature: '',
};

// Paleta extendida estilo Discord ("todos los colores del mundo"): además
// del picker nativo <input type="color"> (que ya cubre cualquier hex), esta
// grilla da acceso de un clic a un espectro completo curado — cada fila
// recorre el círculo cromático más los neutros, igual que el selector de
// color de rol de Discord.
export const PALETTE_COLORS = [
  '#F43F5E', '#EF4444', '#F97316', '#F59E0B', '#EAB308', '#84CC16',
  '#22C55E', '#10B981', '#14B8A6', '#06B6D4', '#0EA5E9', '#3B82F6',
  '#6366F1', '#8B5CF6', '#A855F7', '#D946EF', '#EC4899', '#F472B6',
  '#5865F2', '#57F287', '#FEE75C', '#EB459E', '#ED4245', '#FF7A00',
  '#78716C', '#71717A', '#737373', '#64748B', '#334155', '#0F172A',
];

// Etiqueta corta que muestra el hex seleccionado cuando no calza con
// ninguna de las 5 presets con nombre (accent === 'custom').
export function isCustomAccent(preferences = DEFAULT_PROFILE_PREFERENCES) {
  return preferences.accent === 'custom' && !!preferences.customColor;
}

// Variables CSS a inyectar (via `style`) en el elemento contenedor que use
// alguna de las clases `accent-*` de globals.css — esas clases leen
// `var(--accent)`, así que basta con setearla una vez en el ancestro común
// (botón de perfil, tarjeta de vista previa) para que todo lo que esté
// adentro (avatar, anillo, chevron) tome el color elegido por color-mix().
export function getAccentStyleVars(preferences = DEFAULT_PROFILE_PREFERENCES) {
  if (isCustomAccent(preferences)) {
    return { '--accent': preferences.customColor };
  }
  return undefined;
}

export const ACCENT_OPTIONS = {
  blue: {
    label: 'Azul operativo',
    avatar: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900',
    avatarSoft: 'from-blue-500 to-cyan-400 text-white border-blue-300 dark:border-blue-800',
    card: 'border-blue-300 bg-blue-50/80 shadow-blue-500/10 dark:border-blue-900/70 dark:bg-blue-950/20',
    avatarRing: 'border-blue-300 ring-2 ring-blue-500/20 dark:border-blue-800 dark:ring-blue-400/20',
    chevron: 'text-blue-600 dark:text-blue-300',
  },
  emerald: {
    label: 'Verde control',
    avatar: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
    avatarSoft: 'from-emerald-500 to-teal-400 text-white border-emerald-300 dark:border-emerald-800',
    card: 'border-emerald-300 bg-emerald-50/80 shadow-emerald-500/10 dark:border-emerald-900/70 dark:bg-emerald-950/20',
    avatarRing: 'border-emerald-300 ring-2 ring-emerald-500/20 dark:border-emerald-800 dark:ring-emerald-400/20',
    chevron: 'text-emerald-600 dark:text-emerald-300',
  },
  violet: {
    label: 'Violeta preservación',
    avatar: 'bg-violet-100 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-900',
    avatarSoft: 'from-violet-500 to-fuchsia-400 text-white border-violet-300 dark:border-violet-800',
    card: 'border-violet-300 bg-violet-50/80 shadow-violet-500/10 dark:border-violet-900/70 dark:bg-violet-950/20',
    avatarRing: 'border-violet-300 ring-2 ring-violet-500/20 dark:border-violet-800 dark:ring-violet-400/20',
    chevron: 'text-violet-600 dark:text-violet-300',
  },
  amber: {
    label: 'Ámbar prioridad',
    avatar: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
    avatarSoft: 'from-amber-500 to-orange-400 text-white border-amber-300 dark:border-amber-800',
    card: 'border-amber-300 bg-amber-50/80 shadow-amber-500/10 dark:border-amber-900/70 dark:bg-amber-950/20',
    avatarRing: 'border-amber-300 ring-2 ring-amber-500/20 dark:border-amber-800 dark:ring-amber-400/20',
    chevron: 'text-amber-600 dark:text-amber-300',
  },
  slate: {
    label: 'Grafito ejecutivo',
    avatar: 'bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    avatarSoft: 'from-slate-700 to-slate-500 text-white border-slate-300 dark:border-slate-700',
    card: 'border-slate-300 bg-slate-100/80 shadow-slate-500/10 dark:border-slate-700 dark:bg-slate-900/70',
    avatarRing: 'border-slate-300 ring-2 ring-slate-500/20 dark:border-slate-700 dark:ring-slate-400/20',
    chevron: 'text-slate-600 dark:text-slate-300',
  },
};

export function getProfilePreferences(username) {
  if (typeof window === 'undefined' || !username) return DEFAULT_PROFILE_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(`noatum_profile_preferences_${username}`);
    return { ...DEFAULT_PROFILE_PREFERENCES, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return DEFAULT_PROFILE_PREFERENCES;
  }
}

export function saveProfilePreferences(username, preferences) {
  if (typeof window === 'undefined' || !username) return;
  const next = { ...DEFAULT_PROFILE_PREFERENCES, ...preferences };
  window.localStorage.setItem(`noatum_profile_preferences_${username}`, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(PROFILE_PREFS_EVENT, { detail: { username, preferences: next } }));
}

export function getInitialsAvatarClass(preferences = DEFAULT_PROFILE_PREFERENCES) {
  if (isCustomAccent(preferences)) {
    return preferences.avatarStyle === 'gradient'
      ? 'accent-avatar-gradient border-transparent'
      : 'accent-avatar-solid border-transparent';
  }
  const accent = ACCENT_OPTIONS[preferences.accent] || ACCENT_OPTIONS.blue;
  if (preferences.avatarStyle === 'gradient') return `bg-gradient-to-br ${accent.avatarSoft}`;
  return accent.avatar;
}

// Mismas 5 claves que ACCENT_OPTIONS (avatar/avatarSoft/card/avatarRing/
// chevron), pero resueltas a clases `accent-*` que leen `var(--accent)` en
// vez de utilidades Tailwind fijas — así un color personalizado (cualquier
// hex elegido en el picker) se ve exactamente igual de integrado que los
// 5 presets con nombre, sin tener que generar clases Tailwind al vuelo.
const CUSTOM_ACCENT = {
  avatar: 'accent-avatar-solid',
  avatarSoft: 'accent-avatar-gradient',
  card: 'accent-card',
  avatarRing: 'accent-ring',
  chevron: 'accent-chevron',
};

export function getProfileAccent(preferences = DEFAULT_PROFILE_PREFERENCES) {
  if (isCustomAccent(preferences)) return CUSTOM_ACCENT;
  return ACCENT_OPTIONS[preferences.accent] || ACCENT_OPTIONS.blue;
}
