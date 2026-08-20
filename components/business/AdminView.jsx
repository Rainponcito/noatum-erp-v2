import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { displayNoatumCode, timeAgo } from '@/lib/helpers';
import {
  Settings2, Pencil, ArrowDownToLine, Trash2, Check, Settings, ToggleLeft, ToggleRight,
  ChevronRight, Plus, Gauge, Boxes, ShieldCheck, FolderKanban, Users, MessageCircle, Mail,
  Monitor, Smartphone, MapPin, Clock, ShieldX, Loader2, X, ShieldAlert, UserCog, Wrench, RefreshCw, Truck, Camera, KeyRound,
} from 'lucide-react';
import InstrumentosCatalogoManager from './InstrumentosCatalogoManager';
import WhatsAppConfigPanel from './WhatsAppConfigPanel';
import SoporteTemporalPanel from './SoporteTemporalPanel';
import TextInput from '@/components/ui/TextInput';
import SearchInput from '@/components/ui/SearchInput';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import ColumnSelector from '@/components/ui/ColumnSelector';
import Table, { THead, TBody } from '@/components/ui/Table';
import Card from '@/components/ui/Card';
import HeaderFilter from '@/components/ui/HeaderFilter';
import ItemEditModal from './ItemEditModal';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Modal from '@/components/ui/Modal';
import Field from '@/components/ui/Field';
import { DEFAULT_HEADERS } from '@/lib/constants';
import { formatDisplay } from '@/lib/helpers';
import { ASSIGNABLE_ROLES, ROLES, hasAdminAccess } from '@/lib/permissions';
import { focusFirstError } from '@/lib/formFocus';
import AvatarImg from '@/components/ui/AvatarImg';

const ROLE_BADGE_STYLES = {
  admin: 'bg-red-500/10 text-red-500 border-red-500/20',
  operador: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
  preservacion: 'bg-violet-500/10 text-violet-500 border-violet-500/20',
  operador_grua: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
};

// Icono + color por rol, usado en las tarjetas de resumen de la pestaña
// Usuarios (mismo criterio de color que ROLE_BADGE_STYLES, un nivel más
// arriba en intensidad porque acá van sobre fondo blanco/oscuro plano).
const ROLE_STAT_STYLES = {
  admin: { icon: ShieldAlert, ring: 'bg-red-500/10 text-red-500' },
  operador: { icon: UserCog, ring: 'bg-blue-500/10 text-blue-500' },
  preservacion: { icon: Wrench, ring: 'bg-violet-500/10 text-violet-500' },
  operador_grua: { icon: Truck, ring: 'bg-amber-500/10 text-amber-600' },
};

// Color de avatar determinístico por username: como acá se muestran OTRAS
// cuentas (no la propia), no existe una preferencia de color guardada
// para ellas — este hash da variedad visual estable sin depender de nada
// que solo viva en el localStorage de cada usuario.
const AVATAR_HUES = [
  { bg: 'bg-blue-100 dark:bg-blue-900/50', text: 'text-blue-700 dark:text-blue-300' },
  { bg: 'bg-emerald-100 dark:bg-emerald-900/50', text: 'text-emerald-700 dark:text-emerald-300' },
  { bg: 'bg-violet-100 dark:bg-violet-900/50', text: 'text-violet-700 dark:text-violet-300' },
  { bg: 'bg-amber-100 dark:bg-amber-900/50', text: 'text-amber-700 dark:text-amber-300' },
  { bg: 'bg-rose-100 dark:bg-rose-900/50', text: 'text-rose-700 dark:text-rose-300' },
  { bg: 'bg-cyan-100 dark:bg-cyan-900/50', text: 'text-cyan-700 dark:text-cyan-300' },
];

function avatarPaletteFor(username) {
  const str = String(username || '');
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  return AVATAR_HUES[hash % AVATAR_HUES.length];
}

function RoleBadge({ role }) {
  const label = ASSIGNABLE_ROLES.find((r) => r.value === role)?.label || role;
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${ROLE_BADGE_STYLES[role] || 'bg-slate-500/10 text-slate-500 border-slate-500/20'}`}>
      {label}
    </span>
  );
}

const AVATAR_SIZES = {
  sm: { dim: 'h-8 w-8', text: 'text-xs' },
  md: { dim: 'h-10 w-10', text: 'text-sm' },
  lg: { dim: 'h-12 w-12', text: 'text-base' },
};

function UserAvatar({ u, size = 'sm' }) {
  const { dim, text } = AVATAR_SIZES[size] || AVATAR_SIZES.sm;
  const palette = avatarPaletteFor(u.username);
  return (
    <AvatarImg
      src={u.avatar}
      alt={u.name}
      className={`${dim} shrink-0 rounded-full object-cover border border-slate-300 dark:border-slate-700`}
      fallback={
        <div className={`flex ${dim} shrink-0 items-center justify-center rounded-full ${palette.bg} font-black ${text} ${palette.text} font-mono`}>
          {String(u.name || 'U').slice(0, 1).toUpperCase()}
        </div>
      }
    />
  );
}

function AdminView({
  statuses = [], 
  catalogos, 
  onEditItem, 
  onDeleteItem,
  onDeleteItemsBulk,
  deletingId,
  onAddCatalogo,
  onDeleteCatalogo,
  user,
  customHeaders = {},
  onOpenHeadersConfig,
  exportToExcel,
  showToast
}) {
  const [activeTab, setActiveTab] = useState('materiales'); // 'materiales' | 'validaciones' | 'catalogos' | 'usuarios'
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('proveedores');
  const [newCategoryValue, setNewCategoryValue] = useState('');
  const [newCategoryCodigo, setNewCategoryCodigo] = useState('');
  const [columnFilters, setColumnFilters] = useState({});
  const [sortKey, setSortKey] = useState('id');
  const [sortDir, setSortDir] = useState('asc');
  const [searchDraft, setSearchDraft] = useState('');
  const [query, setQuery] = useState('');
  const [isPending, startTransition] = React.useTransition();
  
  const [rules, setRules] = useState([]);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteItemTarget, setDeleteItemTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [mounted, setMounted] = useState(false);

  const bulkDeleteCodes = useMemo(() => selectedIds.map(id => {
    const found = statuses.find(s => s.item.id === id);
    return displayNoatumCode(found?.item);
  }).filter(Boolean), [selectedIds, statuses]);

  const handleBulkDelete = () => setBulkDeleteOpen(true);

  const confirmBulkDelete = async () => {
    if (bulkDeleting || !onDeleteItemsBulk) return;
    setBulkDeleting(true);
    try {
      await onDeleteItemsBulk(selectedIds);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userForm, setUserForm] = useState({
    username: '',
    name: '',
    role: 'operador',
    password: '',
    email: ''
  });
  // Foto de perfil que Soporte le pone a OTRA persona desde acá — mismo
  // patrón que el propio perfil (PerfilView.jsx: base64 directo en
  // `usuarios.avatar`, sin subirla a ningún storage aparte). `null` =
  // "sin cambios" (se manda tal cual estaba); `''` = "se pidió sacar la
  // foto"; cualquier otra cosa = la foto nueva en base64.
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [avatarBase64, setAvatarBase64] = useState(null);
  const [avatarError, setAvatarError] = useState('');
  const avatarFileInputRef = useRef(null);
  const [usersList, setUsersList] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');

  const fetchUsers = async () => {
    setUsersLoading(true);
    try {
      const res = await fetch('/api/auth/users');
      if (res.ok) {
        const data = await res.json();
        setUsersList(data || []);
      }
    } catch (err) {
      console.error("Error fetching users:", err);
    } finally {
      setUsersLoading(false);
    }
  };

  const userRoleCounts = useMemo(() => {
    const counts = {};
    for (const r of ASSIGNABLE_ROLES) counts[r.value] = 0;
    for (const u of usersList) counts[u.role] = (counts[u.role] || 0) + 1;
    return counts;
  }, [usersList]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (!q) return true;
      return (
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q)
      );
    });
  }, [usersList, userSearch, userRoleFilter]);

  const handleExportUsers = () => {
    const headers = ['Usuario', 'Nombre Completo', 'Correo', 'Rol'];
    const data = filteredUsers.map((u) => [
      u.username,
      u.name,
      u.email || '',
      ASSIGNABLE_ROLES.find((r) => r.value === u.role)?.label || u.role,
    ]);
    exportToExcel(data, 'noatum_usuarios_export.xls', headers);
  };

  // "Sesiones": historial global de accesos, quién entró, desde qué IP y
  // con qué dispositivo — TODAS las cuentas, no una sola (ver
  // /api/auth/accesos). Se abre desde el botón de cualquier fila de
  // Usuarios (mismo gesto de siempre — "Ver sesiones activas"), pero ya
  // no filtra a esa persona: es un único listado global, mismo modal
  // para cualquier fila que lo dispare. No se auto-refresca solo: se
  // recarga al abrir el modal o con el botón manual, mismo criterio que
  // el resto de Administración.
  const [sessionsModalOpen, setSessionsModalOpen] = useState(false);
  const [accesos, setAccesos] = useState([]);
  const [accesosLoading, setAccesosLoading] = useState(false);
  const [accesosGeoMigrated, setAccesosGeoMigrated] = useState(true);
  const [revokingSessionId, setRevokingSessionId] = useState(null);

  const fetchAccesos = useCallback(async () => {
    setAccesosLoading(true);
    try {
      const res = await fetch('/api/auth/accesos');
      const data = await res.json();
      if (res.ok) {
        setAccesos(data.accesos || []);
        setAccesosGeoMigrated(data.geoMigrated !== false);
      }
    } catch (err) {
      console.error('Error fetching accesos:', err);
    } finally {
      setAccesosLoading(false);
    }
  }, []);

  const handleOpenSessions = () => {
    setSessionsModalOpen(true);
    fetchAccesos();
  };

  // Cierra UNA fila puntual (puede ser de cualquier cuenta, no solo la
  // que abrió el modal) — el endpoint ya recibe el username de la fila
  // en la URL, no de quién está mirando. No se saca de la lista: se dan
  // vuelta el badge a "Cerrada", porque esto es un registro histórico,
  // no solo "sesiones activas ahora".
  const handleRevokeAccesoSession = async (row) => {
    setRevokingSessionId(row.id);
    try {
      const res = await fetch(`/api/auth/users/${encodeURIComponent(row.username)}/sessions?id=${row.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cerrar esa sesión.');
      setAccesos((prev) => prev.map((a) => (a.id === row.id ? { ...a, activa: false } : a)));
      showToast?.('Sesión cerrada.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setRevokingSessionId(null);
    }
  };

  const [showAddRuleModal, setShowAddRuleModal] = useState(false);
  const [newRuleForm, setNewRuleForm] = useState({
    id: '',
    nombre: '',
    modulo: '',
    tipo: 'boolean',
    valor: 'true',
    activo: 1,
    descripcion: ''
  });

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchDraft(val);
    startTransition(() => {
      setQuery(val);
    });
  };

  const fetchRules = async () => {
    try {
      const res = await fetch('/api/validaciones');
      if (res.ok) {
        const data = await res.json();
        setRules(data || []);
      }
    } catch (err) {
      console.error("Error fetching rules:", err);
    }
  };

  useEffect(() => {
    if (activeTab === 'validaciones') {
      fetchRules();
    } else if (activeTab === 'usuarios' || activeTab === 'soporte-temporal') {
      fetchUsers();
    }
  }, [activeTab]);

  // La lista de Usuarios no está enganchada a Realtime a propósito — esa
  // tabla tiene la contraseña (hasheada) de cada persona, y Postgres
  // Changes manda la fila COMPLETA a cualquiera que pase la política RLS,
  // sin forma de excluir una columna puntual. Habilitarlo mandaría esos
  // hashes al navegador de cualquier admin/soporte conectado, sin
  // necesidad real. En vez de eso, un poll liviano cada 5s mientras esta
  // pestaña está abierta: si Soporte borra un usuario o le cambia el rol
  // desde otro dispositivo, se refleja acá en segundos sin exponer nada
  // por Realtime ni depender de cambiar de pestaña y volver.
  useEffect(() => {
    if (activeTab !== 'usuarios') return;
    const interval = setInterval(fetchUsers, 5_000);
    return () => clearInterval(interval);
  }, [activeTab]);

  const handleOpenAddUser = () => {
    setUserForm({ username: '', name: '', role: 'operador', password: '', email: '' });
    setUserErrors({});
    setAvatarPreview(null);
    setAvatarBase64(null);
    setAvatarError('');
    setShowAddUserModal(true);
  };

  const handleOpenEditUser = (u) => {
    setEditingUser(u);
    setUserForm({ username: u.username, name: u.name, role: u.role, password: '', email: u.email || '' });
    setUserErrors({});
    setAvatarPreview(u.avatar || null);
    setAvatarBase64(null);
    setAvatarError('');
  };

  const handleAvatarFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setAvatarError('La imagen es demasiado grande. El límite es de 3MB.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setAvatarPreview(reader.result);
      setAvatarBase64(reader.result);
      setAvatarError('');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setAvatarPreview(null);
    setAvatarBase64(''); // string vacío = "sacar la foto" (distinto de null = "sin cambios")
    setAvatarError('');
  };

  const [userErrors, setUserErrors] = useState({});
  const [savingUser, setSavingUser] = useState(false);

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const validateUserForm = (isEdit) => {
    const e = {};
    if (!userForm.username.trim()) e.username = 'El nombre de usuario es obligatorio';
    // Error recurrente: cargar el correo completo como username (ej.
    // "j.perez@gmail.com" en vez de "j.perez") — se corta acá antes de
    // crear la cuenta, no después, porque una vez creada el username ya
    // no se puede editar (ver `disabled={!!editingUser}` en el campo).
    else if (userForm.username.includes('@')) e.username = 'No uses tu correo como nombre de usuario — usa algo corto, ej: j.perez (el correo va en el campo de abajo)';
    if (!userForm.name.trim()) e.name = 'El nombre completo es obligatorio';
    if (!isEdit && !userForm.password) e.password = 'La contraseña es obligatoria';
    else if (userForm.password && userForm.password.length < 6) e.password = 'Mínimo 6 caracteres';
    if (!isEdit && !userForm.email.trim()) e.email = 'El correo electrónico es obligatorio para poder restablecer la contraseña';
    else if (userForm.email.trim() && !EMAIL_REGEX.test(userForm.email.trim())) e.email = 'Ingresa un correo electrónico válido';
    return e;
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (savingUser) return;
    const isEdit = !!editingUser;
    const errs = validateUserForm(isEdit);
    setUserErrors(errs);
    if (Object.keys(errs).length) {
      focusFirstError(errs);
      return;
    }

    const url = '/api/auth/users';
    const method = isEdit ? 'PUT' : 'POST';

    setSavingUser(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Al editar, `username` sigue siendo la cuenta ORIGINAL (para
          // que el servidor sepa cuál fila buscar) y el valor nuevo que
          // se haya escrito en el campo va aparte, en `newUsername` — así
          // se puede corregir un username mal cargado (ej. alguien puso
          // su correo completo por error) sin perder de vista cuál
          // cuenta se está editando.
          username: isEdit ? editingUser.username : userForm.username,
          newUsername: isEdit ? userForm.username : undefined,
          name: userForm.name,
          // Editando una cuenta Soporte: no se manda `role` (ver el bloque
          // bloqueado arriba) para no pisarlo con lo que haya quedado en
          // userForm.role.
          role: editingUser?.role === ROLES.SOPORTE ? undefined : userForm.role,
          password: userForm.password || undefined,
          email: userForm.email.trim() || undefined,
          // null = sin cambios (no se manda); string vacío = sacar la foto.
          avatar: avatarBase64 !== null ? avatarBase64 : undefined
        })
      });

      const data = await res.json();
      if (!res.ok) {
        showToast?.(data.error || 'Ocurrió un error al guardar el usuario.', 'error');
        return;
      }

      showToast?.(isEdit ? 'Usuario actualizado con éxito.' : 'Usuario creado con éxito.');
      setShowAddUserModal(false);
      setEditingUser(null);
      fetchUsers();
    } catch (err) {
      console.error(err);
      showToast?.('No fue posible guardar el usuario. Revisa tu conexión e intenta nuevamente.', 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const [deleteUserTarget, setDeleteUserTarget] = useState(null);
  const [deletingUser, setDeletingUser] = useState(false);

  const handleDeleteUser = (targetUsername) => {
    if (targetUsername.toLowerCase() === user?.username?.toLowerCase()) {
      showToast?.('No puedes eliminar tu propio usuario actual.', 'warning');
      return;
    }
    setDeleteUserTarget(targetUsername);
  };

  const confirmDeleteUser = async () => {
    if (!deleteUserTarget || deletingUser) return;
    setDeletingUser(true);
    try {
      const res = await fetch(`/api/auth/users?username=${deleteUserTarget}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) {
        showToast?.(data.error || 'Error al eliminar el usuario.', 'error');
        return;
      }
      showToast?.('Usuario eliminado.');
      setDeleteUserTarget(null);
      fetchUsers();
    } catch (err) {
      console.error(err);
      showToast?.('No fue posible eliminar el usuario. Revisa tu conexión e intenta nuevamente.', 'error');
    } finally {
      setDeletingUser(false);
    }
  };

  const handleToggleRule = async (rule, nextActive, nextValue = null) => {
    const finalVal = nextValue !== null ? String(nextValue) : rule.valor;
    try {
      const res = await fetch('/api/validaciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: rule.id, valor: finalVal, activo: nextActive })
      });
      if (res.ok) {
        setRules(prev => prev.map(r => r.id === rule.id ? { ...r, valor: finalVal, activo: nextActive ? 1 : 0 } : r));
      } else {
        showToast?.("Error al actualizar la regla de validación", 'error');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleValueChange = (rule, newVal) => {
    setRules(prev => prev.map(r => r.id === rule.id ? { ...r, valor: newVal } : r));
  };

  const [savingRule, setSavingRule] = useState(false);

  const handleAddRule = async (e) => {
    e.preventDefault();
    if (savingRule) return;
    if (!newRuleForm.id.trim() || !newRuleForm.nombre.trim() || !newRuleForm.modulo.trim()) {
      showToast?.("Por favor completa los campos obligatorios.", 'warning');
      return;
    }
    const cleanId = newRuleForm.id.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    setSavingRule(true);
    try {
      const res = await fetch('/api/validaciones', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newRuleForm, id: cleanId })
      });
      if (res.ok) {
        fetchRules();
        setShowAddRuleModal(false);
        setNewRuleForm({
          id: '',
          nombre: '',
          modulo: '',
          tipo: 'boolean',
          valor: 'true',
          activo: 1,
          descripcion: ''
        });
      } else {
        const err = await res.json();
        showToast?.(err.error || "Error al crear la regla", 'error');
      }
    } catch (err) {
      console.error(err);
      showToast?.("No fue posible conectar con el servidor. Revisa tu conexión e intenta nuevamente.", 'error');
    } finally {
      setSavingRule(false);
    }
  };

  const [deleteRuleTarget, setDeleteRuleTarget] = useState(null);
  const [deletingRule, setDeletingRule] = useState(false);

  const handleDeleteRule = (id) => setDeleteRuleTarget(id);

  const confirmDeleteRule = async () => {
    if (!deleteRuleTarget || deletingRule) return;
    setDeletingRule(true);
    try {
      const res = await fetch(`/api/validaciones?id=${encodeURIComponent(deleteRuleTarget)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setRules(prev => prev.filter(r => r.id !== deleteRuleTarget));
        setDeleteRuleTarget(null);
      } else {
        showToast?.("No se pudo eliminar la regla.", 'error');
      }
    } catch (err) {
      console.error(err);
      showToast?.("No fue posible eliminar la regla. Revisa tu conexión e intenta nuevamente.", 'error');
    } finally {
      setDeletingRule(false);
    }
  };

  const allColumns = [
    { key: 'id', label: customHeaders.id || DEFAULT_HEADERS.id },
    { key: 'descripcion', label: customHeaders.descripcion || DEFAULT_HEADERS.descripcion },
    { key: 'proveedor', label: customHeaders.proveedor || DEFAULT_HEADERS.proveedor },
    { key: 'tag', label: customHeaders.tag || DEFAULT_HEADERS.tag },
    { key: 'itemCode', label: customHeaders.itemCode || DEFAULT_HEADERS.itemCode },
    { key: 'unidad', label: customHeaders.unidad || DEFAULT_HEADERS.unidad },
    { key: 'ubicacion', label: customHeaders.ubicacion || DEFAULT_HEADERS.ubicacion },
    { key: 'custodia', label: customHeaders.custodia || DEFAULT_HEADERS.custodia },
    { key: 'estado', label: customHeaders.estado || DEFAULT_HEADERS.estado },
    { key: 'tipoResguardo', label: customHeaders.tipoResguardo || DEFAULT_HEADERS.tipoResguardo },
    { key: 'frecuencia', label: customHeaders.frecuencia || DEFAULT_HEADERS.frecuencia }
  ];

  const [visibleColumns, setVisibleColumns] = useState(['id', 'descripcion', 'proveedor', 'tag', 'ubicacion', 'estado', 'frecuencia']);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem('noatum_visible_cols_admin');
    if (stored) {
      try { setVisibleColumns(JSON.parse(stored)); } catch (err) {}
    }
  }, []);

  useEffect(() => {
    if (mounted) {
      localStorage.setItem('noatum_visible_cols_admin', JSON.stringify(visibleColumns));
    }
  }, [visibleColumns, mounted]);

  const uniqueValuesForCol = useMemo(() => {
    const keys = allColumns.map(c => c.key);
    const map = {};
    for (const key of keys) {
      const set = new Set();
      for (const s of statuses) {
        let cellVal = '';
        if (key === 'id') cellVal = String(displayNoatumCode(s.item));
        else cellVal = String(s.item[key] || '');
        set.add(cellVal);
      }
      map[key] = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return map;
  }, [statuses]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return statuses.filter((s) => {
      // Apply column-specific checklist filters
      for (const [key, selectedList] of Object.entries(columnFilters)) {
        if (!selectedList || selectedList.length === 0) continue;
        let cellVal = '';
        if (key === 'id') cellVal = String(displayNoatumCode(s.item));
        else cellVal = String(s.item[key] || '');

        if (!selectedList.includes(cellVal)) return false;
      }

      if (!q) return true;
      return (
        String(s.item.descripcion || '').toLowerCase().includes(q) ||
        String(displayNoatumCode(s.item)).toLowerCase().includes(q) ||
        String(s.item.tag || '').toLowerCase().includes(q) ||
        String(s.item.proveedor || '').toLowerCase().includes(q)
      );
    });
  }, [statuses, query, columnFilters]);

  // Ordenación interactiva de materiales en Administración
  const ordenados = useMemo(() => {
    let list = [...filtered];
    if (!sortKey) return list;
    const dir = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sortKey === 'id') {
        const valA = a.item.codigoNoatum || '';
        const valB = b.item.codigoNoatum || '';
        return valA.localeCompare(valB, undefined, { numeric: true }) * dir;
      }
      if (sortKey === 'descripcion') {
        return (a.item.descripcion || '').localeCompare(b.item.descripcion || '') * dir;
      }
      if (sortKey === 'proveedor') {
        return (a.item.proveedor || '').localeCompare(b.item.proveedor || '') * dir;
      }
      if (sortKey === 'tag') {
        return (a.item.tag || '').localeCompare(b.item.tag || '') * dir;
      }
      if (sortKey === 'itemCode') {
        return (a.item.itemCode || '').localeCompare(b.item.itemCode || '') * dir;
      }
      if (sortKey === 'unidad') {
        return (a.item.unidad || '').localeCompare(b.item.unidad || '') * dir;
      }
      if (sortKey === 'ubicacion') {
        return (a.item.ubicacion || '').localeCompare(b.item.ubicacion || '') * dir;
      }
      if (sortKey === 'custodia') {
        return (a.item.custodia || '').localeCompare(b.item.custodia || '') * dir;
      }
      if (sortKey === 'estado') {
        return (a.item.estado || '').localeCompare(b.item.estado || '') * dir;
      }
      if (sortKey === 'tipoResguardo') {
        return (a.item.tipoResguardo || '').localeCompare(b.item.tipoResguardo || '') * dir;
      }
      if (sortKey === 'frecuencia') {
        return (a.item.frecuencia || '').localeCompare(b.item.frecuencia || '') * dir;
      }
      return 0;
    });
    return list;
  }, [filtered, sortKey, sortDir]);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleExport = () => {
    const activeCols = allColumns.filter(c => visibleColumns.includes(c.key));
    const headers = activeCols.map(c => c.label);
    const data = ordenados.map(f => activeCols.map(c => f.item[c.key] || ''));
    exportToExcel(data, "noatum_admin_export.xls", headers);
  };

  return (
    <div className="space-y-6 font-sans animate-fade-in">
      {/* Título grande + ícono en placa redondeada con tinte de color, en
          vez de un ícono suelto al lado del texto — mismo lenguaje visual
          que un "large title" de iOS o la cabecera de Google Fotos. */}
      <div data-tour="soporte-header" className="flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/20 to-amber-500/10 ring-1 ring-inset ring-amber-500/20 dark:from-amber-400/15 dark:to-amber-500/5">
          <KeyRound size={22} className="text-amber-600 dark:text-amber-400" strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white select-none">Soporte</h2>
          <p className="text-xs font-semibold text-slate-450 dark:text-slate-500 select-none">Configura reglas corporativas y gestiona la base de datos.</p>
        </div>
      </div>

      {/* Selector segmentado tipo iOS: una sola fila que desliza en vez
          de envolverse en varias filas (antes tapaba media pantalla en
          celular), con la pastilla activa animada de una pestaña a otra
          en vez de aparecer de golpe. */}
      <div className="flex w-full gap-0.5 overflow-x-auto rounded-2xl bg-slate-100/80 p-1 shadow-inner dark:bg-slate-900/60 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent dark:scrollbar-thumb-slate-700 [scrollbar-gutter:stable]">
        {[
          { key: 'materiales', label: 'Materiales', icon: Boxes, count: statuses.length },
          { key: 'validaciones', label: 'Reglas', icon: ShieldCheck, count: rules.length },
          { key: 'catalogos', label: 'Catálogos', icon: FolderKanban },
          { key: 'usuarios', label: 'Usuarios', icon: Users, count: usersList.length },
          { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
          // Solo baseRole (rol real) — un acceso temporal no debe poder
          // administrar otros accesos temporales, ver SoporteTemporalPanel.jsx.
          ...(user?.baseRole === ROLES.SOPORTE ? [{ key: 'soporte-temporal', label: 'Acceso temporal', icon: ShieldAlert }] : []),
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="adminTabIndicator"
                  className="absolute inset-0 rounded-xl bg-white shadow-sm dark:bg-slate-800"
                  transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                />
              )}
              <Icon size={14} strokeWidth={2.5} className="relative z-10" />
              <span className="relative z-10">{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span className={`relative z-10 rounded-full px-1.5 py-0.5 text-[9px] font-black leading-none ${active ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300' : 'bg-slate-300/50 dark:bg-slate-700/60 text-slate-500 dark:text-slate-400'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'whatsapp' && (
        <div className="tab-transition-panel">
          <WhatsAppConfigPanel showToast={showToast} />
        </div>
      )}

      {activeTab === 'soporte-temporal' && user?.baseRole === ROLES.SOPORTE && (
        <div className="tab-transition-panel">
          <SoporteTemporalPanel usersList={usersList} showToast={showToast} />
        </div>
      )}

      {activeTab === 'materiales' && (
        <div className="tab-transition-panel space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {selectedIds.length > 0 ? (
              <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/20 px-3 py-1.5 rounded-xl animate-fade-in select-none">
                <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  {selectedIds.length} seleccionado(s)
                </span>
                <Button 
                  variant="danger" 
                  size="sm" 
                  icon={Trash2} 
                  onClick={handleBulkDelete}
                  className="bg-rose-600 hover:bg-rose-700 text-white font-extrabold"
                >
                  Eliminar seleccionados ({selectedIds.length})
                </Button>
              </div>
            ) : (
              <div />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <ColumnSelector columns={allColumns} visibleColumns={visibleColumns} onChange={setVisibleColumns} />

              <Button variant="secondary" size="md" icon={Pencil} onClick={onOpenHeadersConfig} className="border-slate-250 dark:border-slate-700/60 text-slate-700 dark:text-slate-200">
                Encabezados
              </Button>

              <Button variant="secondary" size="md" icon={ArrowDownToLine} onClick={handleExport} className="border-slate-250 dark:border-slate-700/60 text-slate-700 dark:text-slate-200">
                Exportar a Excel
              </Button>
            </div>
          </div>

          <Table maxH="650px" className="min-w-[1600px] table-fixed">
            <THead>
              <tr>
                {allColumns.filter(c => visibleColumns.includes(c.key)).map((col, idx, arr) => {
                  const colWidths = {
                    id: 'w-32',
                    descripcion: 'w-96',
                    proveedor: 'w-44',
                    tag: 'w-44',
                    itemCode: 'w-44',
                    unidad: 'w-24',
                    ubicacion: 'w-36',
                    custodia: 'w-44',
                    estado: 'w-32',
                    tipoResguardo: 'w-48',
                    frecuencia: 'w-36',
                  };
                  const align = idx === 0 ? 'left' : (idx >= arr.length - 2) ? 'right' : 'center';
                  return (
                    <th
                      key={col.key}
                      className={`px-3.5 py-3 border-r border-slate-200 dark:border-slate-800 select-none font-sans ${colWidths[col.key] || 'w-32'}`}
                    >
                      <HeaderFilter 
                        label={col.label}
                        uniqueValues={uniqueValuesForCol[col.key]}
                        selectedValues={columnFilters[col.key] || []}
                        onChange={(selected) => setColumnFilters(prev => ({ ...prev, [col.key]: selected }))}
                        align={align}
                        onSort={(dir) => {
                          setSortKey(col.key);
                          setSortDir(dir);
                        }}
                        sortDir={sortKey === col.key ? sortDir : null}
                      >
                        {col.label}
                      </HeaderFilter>
                    </th>
                  );
                })}
                <th className="px-3.5 py-3 text-center w-36 select-none font-sans border-l border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Acciones</span>
                    <input 
                      type="checkbox"
                      checked={ordenados.length > 0 && ordenados.every(s => selectedIds.includes(s.item.id))}
                      onChange={() => {
                        const visibleIds = ordenados.map(s => s.item.id);
                        const allSelected = visibleIds.every(id => selectedIds.includes(id));
                        if (allSelected) {
                          setSelectedIds(prev => prev.filter(id => !visibleIds.includes(id)));
                        } else {
                          setSelectedIds(prev => Array.from(new Set([...prev, ...visibleIds])));
                        }
                      }}
                      className="w-4 h-4 rounded border-slate-355 dark:border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
                    />
                  </div>
                </th>
              </tr>
            </THead>
            <TBody>
              {ordenados.map((s) => (
                <tr key={s.item.id} className="hover:bg-primary-500/5 dark:hover:bg-primary-500/5 transition-colors">
                  {visibleColumns.includes('id') && (
                    <td className="px-3.5 py-3.5 border-r border-slate-150 dark:border-slate-800 font-mono font-bold text-slate-500 select-all truncate">{displayNoatumCode(s.item)}</td>
                  )}
                  {visibleColumns.includes('descripcion') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-800 dark:text-slate-205 font-bold font-sans truncate">
                      {s.item.descripcion}
                    </td>
                  )}
                  {visibleColumns.includes('proveedor') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-sans truncate">
                      {s.item.proveedor || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('tag') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-605 dark:text-slate-400 font-mono truncate">
                      {s.item.tag || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('itemCode') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-605 dark:text-slate-400 font-mono truncate">
                      {s.item.itemCode || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('unidad') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 font-mono font-semibold">
                      {s.item.unidad || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('ubicacion') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-605 dark:text-slate-400 font-sans truncate">
                      {s.item.ubicacion || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('custodia') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-606 dark:text-slate-400 font-sans truncate">
                      {s.item.custodia || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('estado') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-center">
                      <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                        s.item.estado === 'Activo' 
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20' 
                          : 'bg-slate-100 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border border-slate-205 dark:border-slate-800'
                      }`}>
                        {s.item.estado}
                      </span>
                    </td>
                  )}
                  {visibleColumns.includes('tipoResguardo') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-605 dark:text-slate-400 font-sans truncate" title={s.item.tipoResguardo || ''}>
                      {s.item.tipoResguardo || '—'}
                    </td>
                  )}
                  {visibleColumns.includes('frecuencia') && (
                    <td className="px-3.5 py-3 border-r border-slate-150 dark:border-slate-800 text-center text-slate-600 dark:text-slate-400 font-mono font-semibold">
                      {s.item.frecuencia || '—'}
                    </td>
                  )}
                  <td className="px-3.5 py-3 text-center w-36 border-l border-slate-150 dark:border-slate-800">
                    <div className="flex items-center justify-center gap-2.5 h-full">
                      {hasAdminAccess(user?.role) ? (
                        <>
                          <button 
                            onClick={() => setEditingItem(s.item)} 
                            className="p-1.5 rounded-lg text-slate-400 dark:text-slate-550 hover:bg-blue-500/10 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer" 
                            title="Editar ítem"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => setDeleteItemTarget(s.item)}
                            className="p-1.5 rounded-lg text-slate-400 dark:text-slate-550 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                            title="Eliminar ítem"
                          >
                            <Trash2 size={13} />
                          </button>
                          <input 
                            type="checkbox"
                            checked={selectedIds.includes(s.item.id)}
                            onChange={() => {
                              setSelectedIds(prev =>
                                prev.includes(s.item.id) 
                                  ? prev.filter(id => id !== s.item.id) 
                                  : [...prev, s.item.id]
                              );
                            }}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-800 text-blue-600 focus:ring-0 cursor-pointer"
                          />
                        </>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-650 font-mono font-bold select-none">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={visibleColumns.length + 1} className="py-12 text-center text-slate-455 dark:text-slate-500 bg-slate-50/50 dark:bg-slate-900/10 font-medium font-sans select-none">
                    Sin resultados en la cuadrícula de administración
                  </td>
                </tr>
              )}
            </TBody>
          </Table>
        </div>
      )}

      {activeTab === 'validaciones' && (
        <div className="tab-transition-panel space-y-4 max-w-5xl">
          <div className="flex justify-between items-center bg-slate-50 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-150 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-800 dark:text-white font-sans uppercase tracking-wider">Configuración de Validaciones</h2>
              <p className="text-xs text-slate-500 font-sans mt-0.5">Controla y personaliza las restricciones de stock, evidencias y checks del sistema.</p>
            </div>
            <Button onClick={() => setShowAddRuleModal(true)} variant="secondary" className="flex items-center gap-1.5 text-xs h-9">
              <Plus size={14} /> Nueva Regla
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rules.map((rule) => {
              const isChecked = rule.activo === 1;
              const isBoolean = rule.tipo === 'boolean';
              return (
                <Card
                  key={rule.id}
                  padding="p-4.5"
                  className="flex flex-col justify-between hover:border-slate-350 dark:hover:border-slate-700/80 hover:shadow-premium-lg transition-all relative group"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wider font-mono bg-slate-50 dark:bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-150 dark:border-slate-855">
                        {rule.modulo}
                      </span>
                      <div className="flex items-center gap-3">
                        <button 
                          onClick={() => handleDeleteRule(rule.id)}
                          className="cursor-pointer text-slate-400 hover:text-red-500 transition-colors p-1"
                          title="Eliminar validación"
                        >
                          <Trash2 size={15} />
                        </button>
                        <button 
                          onClick={() => handleToggleRule(rule, !isChecked)}
                          className="cursor-pointer text-slate-505 hover:text-primary-500 transition-colors"
                          title={isChecked ? "Desactivar validación" : "Activar validación"}
                        >
                          {isChecked ? (
                            <ToggleRight className="text-primary-500" size={32} />
                          ) : (
                            <ToggleLeft size={32} />
                          )}
                        </button>
                      </div>
                    </div>
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-205 mt-2 font-sans">{rule.nombre}</h3>
                    <p className="text-xs text-slate-500 leading-relaxed font-sans">{rule.descripcion}</p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-1 select-all">ID: {rule.id}</p>
                  </div>

                  <div className="mt-4 border-t border-slate-100 dark:border-slate-800/80 pt-3 flex items-center justify-between gap-3 font-sans">
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 font-semibold">
                      Estado: <strong className={isChecked ? "text-emerald-705 dark:text-emerald-450" : "text-slate-455"}>{isChecked ? "ACTIVO" : "INACTIVO"}</strong>
                    </span>
                    
                    {!isBoolean && (
                      <div className="flex items-center gap-1.5 max-w-[120px]">
                        <TextInput 
                          type="number"
                          value={rule.valor}
                          onChange={(e) => handleValueChange(rule, e.target.value)}
                          className="h-8 text-center text-xs py-1"
                        />
                        <button 
                          onClick={() => handleToggleRule(rule, isChecked, rule.valor)}
                          className="p-2 rounded-lg bg-primary-500/10 text-primary-500 hover:bg-primary-500/20 transition-colors cursor-pointer"
                          title="Guardar valor"
                        >
                          <Check size={14} />
                        </button>
                      </div>
                    )}

                    {isBoolean && (
                      <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-150 dark:border-slate-800 font-mono">
                        <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                          VALOR: {rule.valor === 'true' ? 'VERDADERO' : 'FALSO'}
                        </span>
                        <button 
                          onClick={() => handleToggleRule(rule, isChecked, rule.valor === 'true' ? 'false' : 'true')}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer ml-1 text-slate-400 hover:text-slate-650"
                          title="Invertir valor booleano"
                        >
                          <Pencil size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {showAddRuleModal && (
        <Modal 
          open={showAddRuleModal} 
          onClose={() => setShowAddRuleModal(false)}
          title="Crear Regla de Validación"
          subtitle="Agrega una nueva regla de validación de datos o configuración al sistema."
        >
          <form onSubmit={handleAddRule} className="space-y-4 font-sans text-slate-850 dark:text-slate-200">
            <Field label="Identificador Único (ID)" required hint="Minúsculas, números y guiones bajos (ej: fmr_required)">
              <TextInput 
                value={newRuleForm.id} 
                onChange={(e) => setNewRuleForm(prev => ({ ...prev, id: e.target.value }))}
                placeholder="ej: stock_minimo_bodega"
                required
              />
            </Field>

            <Field label="Nombre descriptivo de la regla" required>
              <TextInput 
                value={newRuleForm.nombre} 
                onChange={(e) => setNewRuleForm(prev => ({ ...prev, nombre: e.target.value }))}
                placeholder="ej: Validar stock mínimo de alerta"
                required
              />
            </Field>

            <Field label="Módulo / Categoría" required>
              <TextInput 
                value={newRuleForm.modulo} 
                onChange={(e) => setNewRuleForm(prev => ({ ...prev, modulo: e.target.value }))}
                placeholder="ej: stock, recepciones, preservacion..."
                required
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Tipo de Valor" required>
                <select
                  value={newRuleForm.tipo}
                  onChange={(e) => {
                    const t = e.target.value;
                    setNewRuleForm(prev => ({ ...prev, tipo: t, valor: t === 'boolean' ? 'true' : '0' }));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-semibold outline-none text-slate-900 dark:text-slate-100"
                >
                  <option value="boolean">Booleano (Verdadero / Falso)</option>
                  <option value="number">Numérico (Entero)</option>
                </select>
              </Field>

              <Field label="Valor Inicial" required>
                {newRuleForm.tipo === 'boolean' ? (
                  <select
                    value={newRuleForm.valor}
                    onChange={(e) => setNewRuleForm(prev => ({ ...prev, valor: e.target.value }))}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-semibold outline-none text-slate-900 dark:text-slate-100"
                  >
                    <option value="true">Verdadero</option>
                    <option value="false">Falso</option>
                  </select>
                ) : (
                  <TextInput 
                    type="number"
                    value={newRuleForm.valor}
                    onChange={(e) => setNewRuleForm(prev => ({ ...prev, valor: e.target.value }))}
                    required
                  />
                )}
              </Field>
            </div>

            <Field label="Descripción / Explicación">
              <textarea
                value={newRuleForm.descripcion}
                onChange={(e) => setNewRuleForm(prev => ({ ...prev, descripcion: e.target.value }))}
                placeholder="Explica qué hace esta validación o regla en el sistema..."
                rows={3}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-semibold outline-none text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30"
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowAddRuleModal(false)} disabled={savingRule}>
                Cancelar
              </Button>
              <Button type="submit" loading={savingRule} disabled={savingRule}>
                {savingRule ? 'Guardando…' : 'Crear Regla'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {activeTab === 'catalogos' && (
        <div className="tab-transition-panel space-y-4 max-w-5xl text-slate-800 dark:text-slate-200">
          <div className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-150 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-800 dark:text-white font-sans uppercase tracking-wider">Gestión de Catálogos (Listas Desplegables)</h2>
            <p className="text-xs text-slate-500 font-sans mt-0.5">Agrega y elimina elementos que aparecen en los menús desplegables del ERP.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Sidebar list of categories */}
            <div className="md:col-span-1 flex flex-col gap-1">
              {[
                { key: 'proveedores', label: 'Proveedores' },
                { key: 'unidades', label: 'Unidades de Medida' },
                { key: 'ubicaciones', label: 'Ubicaciones en Bodega' },
                { key: 'custodios', label: 'Custodia / Dueños' },
                { key: 'tiposResguardo', label: 'Protocolos de Resguardo' },
                { key: 'responsables', label: 'Responsables' }
              ].map(cat => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.key);
                    setNewCategoryValue('');
                    setNewCategoryCodigo('');
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-all duration-150 cursor-pointer ${
                    selectedCategory === cat.key
                      ? 'bg-primary-500 text-white shadow-sm'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-650 dark:text-slate-400'
                  }`}
                >
                  {cat.label}
                </button>
              ))}

              <div className="mt-3 mb-1 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-550 select-none">
                Protocolo de Preservación
              </div>
              {[
                { key: 'trabajosRealizados', label: 'Nomenclatura Trabajos Realizados' },
                { key: 'frecuenciasMantenimiento', label: 'Frecuencias de Mantención' },
                { key: 'tiposMantenimiento', label: 'Tipos de Mantención' },
                { key: 'estadosBodega', label: 'Estados de Bodega' },
                { key: 'tiposAlmacenamiento', label: 'Categorías de Almacenamiento' }
              ].map(cat => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.key);
                    setNewCategoryValue('');
                    setNewCategoryCodigo('');
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-all duration-150 cursor-pointer ${
                    selectedCategory === cat.key
                      ? 'bg-primary-500 text-white shadow-sm'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-650 dark:text-slate-400'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('instrumentos');
                  setNewCategoryValue('');
                  setNewCategoryCodigo('');
                }}
                className={`w-full flex items-center gap-1.5 text-left px-3 py-2 rounded-lg text-xs font-bold transition-all duration-150 cursor-pointer ${
                  selectedCategory === 'instrumentos'
                    ? 'bg-primary-500 text-white shadow-sm'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-650 dark:text-slate-400'
                }`}
              >
                <Gauge size={13} /> Instrumentos
              </button>
            </div>

            {/* List and add form */}
            {selectedCategory === 'instrumentos' ? (
              <div className="md:col-span-3">
                <InstrumentosCatalogoManager showToast={showToast} />
              </div>
            ) : (
              <div className="md:col-span-3 bg-white dark:bg-[#0E0E0F] p-4.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4 shadow-premium">
                {/* Form to add */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const val = newCategoryValue.trim().toUpperCase();
                    if (!val) return;
                    if (selectedCategory === 'trabajosRealizados' && !newCategoryCodigo.trim()) {
                      showToast?.('El código (ej. "L") es obligatorio para la nomenclatura de trabajos realizados.', 'error');
                      return;
                    }
                    if (onAddCatalogo) {
                      const codigo = selectedCategory === 'trabajosRealizados' ? newCategoryCodigo.trim().toUpperCase() : undefined;
                      await onAddCatalogo(selectedCategory, val, codigo);
                      setNewCategoryValue('');
                      setNewCategoryCodigo('');
                    }
                  }}
                  className="flex gap-2"
                >
                  {selectedCategory === 'trabajosRealizados' && (
                    <TextInput
                      value={newCategoryCodigo}
                      onChange={(e) => setNewCategoryCodigo(e.target.value)}
                      placeholder="Código (L, G, C...)"
                      className="w-36"
                      maxLength={4}
                    />
                  )}
                  <TextInput
                    value={newCategoryValue}
                    onChange={(e) => setNewCategoryValue(e.target.value)}
                    placeholder={`Nueva opción para ${selectedCategory}...`}
                    className="flex-1"
                  />
                  <Button type="submit" className="text-xs h-[38px]">Agregar</Button>
                </form>

                {/* Options list */}
                <div className="border border-slate-150 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="bg-slate-50 dark:bg-slate-900/80 px-3 py-2 border-b border-slate-150 dark:border-slate-800 text-[10px] font-bold text-slate-400 uppercase tracking-wider select-none">
                    Elementos registrados ({catalogos[selectedCategory]?.length || 0})
                  </div>

                  {(!catalogos[selectedCategory] || catalogos[selectedCategory].length === 0) ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-500 font-medium">
                      Sin elementos registrados en este catálogo.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-150 dark:divide-slate-800 max-h-[400px] overflow-y-auto scrollbar-thin">
                      {catalogos[selectedCategory].map((val) => {
                        const codigo = catalogos.__withCodes?.[selectedCategory]?.find((c) => c.valor === val)?.codigo;
                        return (
                          <div key={val} className="flex justify-between items-center px-4 py-2.5 hover:bg-slate-50/50 dark:hover:bg-slate-900/10 transition-colors">
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 select-all font-mono">
                              {codigo ? `${codigo} — ${val}` : val}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteCatalogo && onDeleteCatalogo(selectedCategory, val)}
                              className="text-slate-400 hover:text-red-500 transition-colors p-1 cursor-pointer"
                              title={`Eliminar "${val}"`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'usuarios' && (
        <div className="tab-transition-panel space-y-5 font-sans">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                Gestión de Usuarios
              </h3>
              <p className="text-xs font-semibold text-slate-505 dark:text-slate-400 mt-1">
                Visualiza, edita credenciales, cambia roles, revisa sesiones activas o da de baja a los usuarios del sistema.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchUsers}
                disabled={usersLoading}
                className="p-2 rounded-lg border-2 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer text-slate-600 dark:text-slate-400 disabled:opacity-50 disabled:cursor-not-allowed"
                title="Actualizar lista"
              >
                <RefreshCw size={15} className={usersLoading ? 'animate-spin' : ''} />
              </button>
              <Button variant="secondary" size="md" icon={ArrowDownToLine} onClick={handleExportUsers} className="border-slate-250 dark:border-slate-700/60 text-slate-700 dark:text-slate-200">
                Exportar
              </Button>
              <Button onClick={handleOpenAddUser} className="flex items-center gap-1.5 text-xs h-9 font-extrabold shadow-sm">
                <Plus size={16} />
                <span>Crear Usuario</span>
              </Button>
            </div>
          </div>

          {/* Tarjetas de resumen por rol */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card padding="p-4" className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-500/10 text-slate-600 dark:text-slate-300">
                <Users size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-black text-slate-900 dark:text-white leading-none">{usersList.length}</p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-1">Total usuarios</p>
              </div>
            </Card>
            {ASSIGNABLE_ROLES.map((r) => {
              const style = ROLE_STAT_STYLES[r.value] || ROLE_STAT_STYLES.operador;
              const Icon = style.icon;
              return (
                <Card key={r.value} padding="p-4" className="flex items-center gap-3">
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${style.ring}`}>
                    <Icon size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xl font-black text-slate-900 dark:text-white leading-none">{userRoleCounts[r.value] || 0}</p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-1 truncate">{r.label}</p>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Búsqueda y filtro por rol */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <SearchInput
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              onClear={() => setUserSearch('')}
              placeholder="Buscar por usuario, nombre o correo..."
              inputClassName="normal-case"
              className="flex-1"
            />
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                onClick={() => setUserRoleFilter('all')}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  userRoleFilter === 'all'
                    ? 'bg-slate-800 border-slate-800 text-white dark:bg-white dark:border-white dark:text-slate-900'
                    : 'border-slate-250 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Todos
              </button>
              {ASSIGNABLE_ROLES.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setUserRoleFilter(r.value)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    userRoleFilter === r.value
                      ? `${ROLE_BADGE_STYLES[r.value]} border-current`
                      : 'border-slate-250 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <EmptyState
              icon={Settings2}
              title="Sin usuarios"
              subtitle={usersList.length === 0 ? "No se encontraron usuarios en la base de datos." : "Ningún usuario coincide con la búsqueda o el filtro aplicado."}
            />
          ) : (
            <>
              {/* Vista Escritorio: Tabla */}
              <div className="hidden md:block">
                <Table maxH="600px">
                  <THead>
                    <tr>
                      <th className="px-4 py-3 text-left w-16 font-sans">Foto</th>
                      <th className="px-4 py-3 text-left w-36 font-sans">Usuario</th>
                      <th className="px-4 py-3 text-left w-48 font-sans">Nombre Completo</th>
                      <th className="px-4 py-3 text-left w-56 font-sans">Correo</th>
                      <th className="px-4 py-3 text-left w-32 font-sans">Rol</th>
                      <th className="px-4 py-3 text-right font-sans">Acciones</th>
                    </tr>
                  </THead>
                  <TBody>
                    {filteredUsers.map((u) => (
                      <tr key={u.username} className="hover:bg-primary-500/5 dark:hover:bg-primary-500/5 transition-colors">
                        <td className="px-4 py-3 border-r border-slate-150 dark:border-slate-800">
                          <UserAvatar u={u} size="sm" />
                        </td>
                        <td className="px-4 py-3 border-r border-slate-150 dark:border-slate-800 font-mono font-bold text-slate-900 dark:text-white">
                          @{u.username}
                        </td>
                        <td className="px-4 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-semibold">
                          {u.name}
                        </td>
                        <td className="px-4 py-3 border-r border-slate-150 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs">
                          {u.email || '—'}
                        </td>
                        <td className="px-4 py-3 border-r border-slate-150 dark:border-slate-800">
                          <RoleBadge role={u.role} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={handleOpenSessions}
                              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-blue-500/10 hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer text-slate-600 dark:text-slate-400"
                              title="Ver sesiones"
                            >
                              <Monitor size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditUser(u)}
                              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer text-slate-600 dark:text-slate-400"
                              title="Editar usuario"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={u.username.toLowerCase() === user?.username?.toLowerCase()}
                              onClick={() => handleDeleteUser(u.username)}
                              className="p-1.5 rounded-lg border border-red-500/20 bg-red-500/5 hover:bg-red-500/10 transition cursor-pointer text-red-600 dark:text-red-400 disabled:opacity-30 disabled:cursor-not-allowed"
                              title="Eliminar usuario"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </TBody>
                </Table>
              </div>

              {/* Vista Móvil: Tarjetas */}
              <div className="block md:hidden space-y-3">
                {filteredUsers.map((u) => (
                  <Card key={u.username} padding="p-4">
                    <div className="flex items-center gap-3">
                      <UserAvatar u={u} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{u.name}</p>
                        <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">@{u.username}</p>
                        {u.email && <p className="truncate text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{u.email}</p>}
                      </div>
                      <RoleBadge role={u.role} />
                    </div>
                    <div className="mt-3 flex gap-2 border-t border-slate-100 dark:border-slate-800/80 pt-3">
                      <Button variant="secondary" size="sm" icon={Monitor} onClick={handleOpenSessions} className="flex-1">
                        Sesiones
                      </Button>
                      <Button variant="secondary" size="sm" icon={Pencil} onClick={() => handleOpenEditUser(u)} className="flex-1">
                        Editar
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        icon={Trash2}
                        disabled={u.username.toLowerCase() === user?.username?.toLowerCase()}
                        onClick={() => handleDeleteUser(u.username)}
                        className="flex-1"
                      >
                        Eliminar
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {sessionsModalOpen && (
        <Modal
          open={sessionsModalOpen}
          onClose={() => setSessionsModalOpen(false)}
          title="Sesiones"
          subtitle="Quién inició sesión, desde qué IP y con qué dispositivo — todas las cuentas, sin importar si la sesión sigue abierta."
        >
          <div className="space-y-4 font-sans">
            {!accesosGeoMigrated && (
              <div className="rounded-xl border-2 border-amber-500/30 bg-amber-500/10 p-3 text-xs font-semibold text-amber-700 dark:text-amber-400">
                Falta correr una migración en Supabase para ver ciudad/país junto a la IP — SQL Editor → pegar y ejecutar <code className="rounded bg-amber-500/15 px-1 py-0.5 font-mono">supabase/migrations/2026_sesiones_activas_geo.sql</code>. Mientras tanto, IP y dispositivo se siguen viendo normal.
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={fetchAccesos}
                disabled={accesosLoading}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border-2 border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {accesosLoading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                <span>Actualizar</span>
              </button>
            </div>

            {accesosLoading && accesos.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-14 text-xs font-bold text-slate-500 dark:text-slate-400">
                <Loader2 size={16} className="animate-spin" />
                Cargando sesiones...
              </div>
            ) : accesos.length > 0 ? (
              <div className="space-y-2 max-h-[420px] overflow-y-auto scrollbar-thin pr-1">
                {accesos.map((a) => {
                  const isMobileDevice = /android|ios|iphone|ipad|ipod/i.test(a.dispositivo || '');
                  const DeviceIcon = isMobileDevice ? Smartphone : Monitor;
                  const revoking = revokingSessionId === a.id;
                  return (
                    <div key={a.id} className="flex flex-col gap-3 rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-3">
                        <UserAvatar u={{ name: a.name, username: a.username, avatar: a.avatar }} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{a.name}</p>
                            {a.role && <RoleBadge role={a.role} />}
                          </div>
                          <p className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">@{a.username}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            <span className="flex items-center gap-1"><DeviceIcon size={11} />{a.dispositivo}</span>
                            {a.ip && (
                              <span className="flex items-center gap-1">
                                <MapPin size={11} />
                                {a.ip}
                                {[a.ciudad, a.pais].filter(Boolean).length > 0 && ` · ${a.bandera ? `${a.bandera} ` : ''}${[a.ciudad, a.pais].filter(Boolean).join(', ')}`}
                              </span>
                            )}
                            <span className="flex items-center gap-1"><Clock size={11} />{timeAgo(a.createdAt)}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
                        <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${a.activa ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-slate-300/50 dark:bg-slate-700/60 text-slate-500 dark:text-slate-400'}`}>
                          {a.activa ? 'Activa' : 'Cerrada'}
                        </span>
                        {a.activa && (
                          <button
                            type="button"
                            onClick={() => handleRevokeAccesoSession(a)}
                            disabled={revoking}
                            className="flex items-center gap-1.5 rounded-lg border-2 border-red-500/20 bg-red-500/5 px-3 py-1.5 text-xs font-bold text-red-600 dark:text-red-400 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                          >
                            {revoking ? <Loader2 size={13} className="animate-spin" /> : <ShieldX size={13} />}
                            <span>Cerrar sesión</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                Todavía no hay sesiones registradas.
              </div>
            )}
          </div>
        </Modal>
      )}

      {(showAddUserModal || !!editingUser) && (
        <Modal
          open={showAddUserModal || !!editingUser}
          onClose={() => { setShowAddUserModal(false); setEditingUser(null); }}
          title={editingUser ? `Editar Usuario: @${editingUser.username}` : "Crear Nuevo Usuario"}
          subtitle={editingUser ? "Modifica los datos del usuario o reestablece su contraseña." : "Registra un nuevo operador, encargado de preservación o administrador en el sistema."}
        >
          <form onSubmit={handleSaveUser} className="space-y-4 font-sans text-slate-800 dark:text-slate-200">
            {/* Foto de perfil — mismo patrón que PerfilView.jsx (base64
                directo, sin storage aparte): Soporte se la puede poner o
                cambiar a cualquier usuario desde acá, no solo cada quien
                a la suya propia. */}
            <div className="flex items-center gap-4">
              <div className="group relative h-16 w-16 shrink-0">
                <AvatarImg
                  src={avatarPreview}
                  alt=""
                  className="h-full w-full rounded-full border-2 border-slate-200 dark:border-slate-700 object-cover"
                  fallback={
                    <div className="flex h-full w-full items-center justify-center rounded-full border-2 border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xl font-black text-slate-400">
                      {String(userForm.name || 'U').slice(0, 1).toUpperCase()}
                    </div>
                  }
                />
                <button
                  type="button"
                  onClick={() => avatarFileInputRef.current?.click()}
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-slate-950/65 opacity-0 transition-opacity duration-150 group-hover:opacity-100 cursor-pointer text-white"
                  title="Cambiar foto de perfil"
                >
                  <Camera size={18} />
                </button>
                <input type="file" ref={avatarFileInputRef} onChange={handleAvatarFileChange} accept="image/*" className="hidden" />
              </div>
              <div className="flex flex-col gap-1">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Foto de perfil</p>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => avatarFileInputRef.current?.click()}>
                    {avatarPreview ? 'Cambiar' : 'Subir foto'}
                  </Button>
                  {avatarPreview && (
                    <Button type="button" variant="ghost" size="sm" onClick={handleRemoveAvatar}>
                      Quitar
                    </Button>
                  )}
                </div>
                {avatarError && <p className="text-[11px] font-semibold text-rose-500">{avatarError}</p>}
              </div>
            </div>

            <Field
              label="Nombre de Usuario (Username)"
              required
              hint={editingUser ? 'Si lo cambias, esa persona tiene que cerrar sesión y volver a entrar con el nuevo username.' : 'Identificador único, corto, SIN correo — ej. m.miqueles (el correo va en su propio campo, más abajo)'}
              error={userErrors.username}
              name="username"
            >
              <TextInput
                value={userForm.username}
                onChange={(e) => setUserForm(prev => ({ ...prev, username: e.target.value.toLowerCase().replace(/\s/g, '') }))}
                placeholder="ej: j.perez"
                error={userErrors.username}
              />
            </Field>

            <Field label="Nombre Completo" required error={userErrors.name} name="name">
              <TextInput
                value={userForm.name}
                onChange={(e) => setUserForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder="ej: Juan Pérez"
                error={userErrors.name}
              />
            </Field>

            <Field label="Correo Electrónico" required={!editingUser} hint="Necesario para restablecer la contraseña y para el código de verificación al iniciar sesión" error={userErrors.email} name="email">
              <TextInput
                type="email"
                value={userForm.email}
                onChange={(e) => setUserForm(prev => ({ ...prev, email: e.target.value }))}
                placeholder="ej: j.perez@noatum.com"
                error={userErrors.email}
              />
            </Field>

            {editingUser?.role === ROLES.SOPORTE ? (
              // Soporte no aparece en ASSIGNABLE_ROLES a propósito (no
              // autoasignable) — un <select> controlado con un value que no
              // matchea ninguna <option> muestra igual la primera opción
              // ("Administrador") aunque el valor real siga siendo soporte,
              // lo que llevó a guardar por error "Administrador" pisando el
              // rol real. Acá se bloquea directo: ni se muestra editable ni
              // se manda `role` en el guardado (ver handleSaveUser).
              <Field label="Rol del Usuario">
                <div className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-3.5 py-2 text-sm font-bold text-slate-500 dark:text-slate-400">
                  Soporte — no editable desde aquí
                </div>
              </Field>
            ) : (
              <Field label="Rol del Usuario" required>
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm(prev => ({ ...prev, role: e.target.value }))}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-semibold outline-none text-slate-900 dark:text-slate-100"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </Field>
            )}

            <Field
              label={editingUser ? "Nueva Contraseña (Opcional)" : "Contraseña"}
              required={!editingUser}
              hint={editingUser ? "Déjalo vacío si no deseas cambiar la contraseña del usuario" : "Mínimo 6 caracteres"}
              error={userErrors.password}
              name="password"
            >
              <TextInput
                type="password"
                value={userForm.password}
                onChange={(e) => setUserForm(prev => ({ ...prev, password: e.target.value }))}
                placeholder={editingUser ? "Ingresa una nueva contraseña para reestablecer" : "Ingresa contraseña"}
                error={userErrors.password}
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => { setShowAddUserModal(false); setEditingUser(null); }} disabled={savingUser}>
                Cancelar
              </Button>
              <Button type="submit" loading={savingUser} disabled={savingUser}>
                {savingUser ? 'Guardando…' : (editingUser ? "Guardar Cambios" : "Crear Usuario")}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      <ItemEditModal
        open={!!editingItem}
        onClose={() => setEditingItem(null)}
        catalogos={catalogos}
        onAddCatalogo={onAddCatalogo}
        item={editingItem}
        onSave={async (data) => { const ok = await onEditItem(editingItem.id, data); if (ok) setEditingItem(null); }}
      />

      <ConfirmDeleteModal
        open={!!deleteItemTarget}
        title="Eliminar material"
        confirmLabel="Eliminar material"
        deleting={!!deleteItemTarget && deletingId === deleteItemTarget.id}
        identificacion={deleteItemTarget ? [
          { label: 'Código Noatum', valor: displayNoatumCode(deleteItemTarget) },
          { label: 'Item Code', valor: deleteItemTarget.itemCode },
          { label: 'TAG', valor: deleteItemTarget.tag },
          { label: 'Descripción', valor: deleteItemTarget.descripcion },
        ] : []}
        onCancel={() => setDeleteItemTarget(null)}
        onConfirm={async () => {
          const ok = await onDeleteItem(deleteItemTarget.id);
          if (ok) setDeleteItemTarget(null);
        }}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        tone="danger"
        title="Eliminar materiales seleccionados"
        description={`Se eliminarán ${selectedIds.length} material(es): ${bulkDeleteCodes.join(', ')}. Esta acción no se puede deshacer.`}
        confirmLabel={`Eliminar ${selectedIds.length} material(es)`}
        loadingLabel="Eliminando…"
        loading={bulkDeleting}
        onConfirm={confirmBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />

      <ConfirmDialog
        open={!!deleteUserTarget}
        tone="danger"
        title="Eliminar usuario"
        description={`Se eliminará el usuario @${deleteUserTarget}. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar usuario"
        loadingLabel="Eliminando…"
        loading={deletingUser}
        onConfirm={confirmDeleteUser}
        onCancel={() => setDeleteUserTarget(null)}
      />

      <ConfirmDialog
        open={!!deleteRuleTarget}
        tone="danger"
        title="Eliminar regla de validación"
        description={`Se eliminará la regla "${deleteRuleTarget}". Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar regla"
        loadingLabel="Eliminando…"
        loading={deletingRule}
        onConfirm={confirmDeleteRule}
        onCancel={() => setDeleteRuleTarget(null)}
      />
    </div>
  );
}

export default React.memo(AdminView);
