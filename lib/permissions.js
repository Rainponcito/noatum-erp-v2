// Matriz de roles y permisos del ERP. Única fuente de verdad para qué
// módulos ve cada rol en el menú (Sidebar/BottomNavBar) y para qué roles
// puede aceptar cada endpoint protegido del backend (ver
// lib/auth/requireRole.js). Todos los roles trabajan sobre la misma base
// de datos — esto solo filtra visibilidad/autorización, nunca separa datos.
//
// Únicos roles del sistema: Administrador, Operador, Preservación. Los
// roles heredados (Calidad, Supervisor, Auditor) fueron retirados por
// completo del código — un usuario con uno de esos roles en la base de
// datos ya no obtiene ningún acceso especial (ver requireRole.js), porque
// ningún valor de ROLES los incluye. Esto es intencional.

export const ROLES = {
  ADMIN: 'admin',
  OPERADOR: 'operador',
  PRESERVACION: 'preservacion',
  // Operadores de grúa horquilla/telescópica: rol acotado a propósito,
  // solo ve Carga/Descarga de Camión (más Avance por Turno y Perfil, que
  // ya son ALL_ROLES) — no el resto de módulos de un Operador normal.
  OPERADOR_GRUA: 'operador_grua',
  // Rol especial, no autoasignable: acceso absoluto a todo el sistema, sin
  // excepción (ver canAccessModule y requireRole.js — ambos lo dejan pasar
  // antes de mirar cualquier lista de roles permitidos). A propósito NO
  // está en ASSIGNABLE_ROLES, así que nunca aparece en el selector de rol
  // al crear/editar un usuario — ningún Admin (ni siquiera desde la propia
  // cuenta) puede otorgárselo a nadie por la UI. Solo se asigna a mano
  // directo en la base de datos.
  SOPORTE: 'soporte',
};

export const ALL_ROLES = Object.values(ROLES);
export const PRIMARY_ROLES = [ROLES.ADMIN, ROLES.OPERADOR, ROLES.PRESERVACION, ROLES.OPERADOR_GRUA];

// Lista "trampa" para requireRole()/MODULE_ACCESS cuando algo debe quedar
// exclusivo de Soporte: como Soporte ya pasa cualquier lista antes de
// llegar a este arreglo (ver el bypass más abajo), poner solo SOPORTE acá
// hace que cualquier otro rol —incluido Admin— quede afuera.
export const ONLY_SOPORTE = [ROLES.SOPORTE];

// Roles válidos que puede tener un usuario (creación y edición). SOPORTE
// queda fuera a propósito (ver comentario en ROLES.SOPORTE).
export const ASSIGNABLE_ROLES = [
  { value: ROLES.ADMIN, label: 'Administrador' },
  { value: ROLES.OPERADOR, label: 'Operador' },
  { value: ROLES.PRESERVACION, label: 'Preservación' },
  { value: ROLES.OPERADOR_GRUA, label: 'Operador de Grúas' },
];

export const PRIMARY_ASSIGNABLE_ROLES = ASSIGNABLE_ROLES;

// Nombre legible de un rol para mostrar en pantalla (ej. "operador_grua"
// -> "Operador de Grúas") — sin esto, cualquier lugar que muestre
// `user.role` directo termina mostrando el valor crudo de la base de
// datos. SOPORTE no está en ASSIGNABLE_ROLES a propósito, así que cae al
// fallback (el valor crudo "soporte", que ya se lee bien tal cual).
export function roleLabel(role) {
  return ASSIGNABLE_ROLES.find((r) => r.value === role)?.label || role;
}

// Módulos (claves de `view` usadas por AppContent) visibles por rol.
export const MODULE_ACCESS = {
  dashboard: [ROLES.ADMIN, ROLES.OPERADOR],
  items: [ROLES.ADMIN, ROLES.OPERADOR],
  recepciones: [ROLES.ADMIN, ROLES.OPERADOR],
  despachos: [ROLES.ADMIN, ROLES.OPERADOR],
  stock: [ROLES.ADMIN, ROLES.OPERADOR],
  'guias-despacho': [ROLES.ADMIN, ROLES.OPERADOR],
  'mapa-bodega': [ROLES.ADMIN, ROLES.OPERADOR],
  // Solo Operador de Grúas (más Admin) — un Operador normal no maneja
  // camiones, ese registro es exclusivo de quien opera la grúa.
  'carga-descarga': [ROLES.ADMIN, ROLES.OPERADOR_GRUA],
  'preservacion-resumen': [ROLES.PRESERVACION],
  // "ejecuciones" es la clave histórica de la vista; ahora renderiza el
  // Centro de Preservación completo (ver CentroPreservacionView.jsx).
  ejecuciones: [ROLES.ADMIN, ROLES.PRESERVACION],
  movimientos: [ROLES.ADMIN, ROLES.OPERADOR],
  // Gestión de usuarios: exclusiva de Soporte a partir de acá — Admin ya
  // no entra (a propósito, ver ONLY_SOPORTE). Admin conserva todo lo demás.
  admin: ONLY_SOPORTE,
  auditoria: [ROLES.ADMIN],
  // Editar/borrar los registros que alimentan el avance por turno
  // (reubicaciones, chequeos, carga/descarga) — Soporte entra igual vía
  // el bypass de canAccessModule/requireRole, no hace falta listarlo acá.
  'historial-actividad': [ROLES.ADMIN],
  // Ranking de actividad: visible para todo el equipo a propósito (es un
  // marcador motivacional de volumen, no una evaluación privada).
  ranking: ALL_ROLES,
  // Camiones recepcionados por turno: mismo criterio que ranking, mismo
  // equipo, mismo reporte histórico — visible para todos.
  camiones: ALL_ROLES,
  // Torre de Control: pantalla de solo lectura pensada para quedar
  // colgada en un monitor de la bodega — mismos datos que ya ve
  // cualquiera en Avance por Turno/Dashboard, solo que juntos y grandes.
  'torre-control': ALL_ROLES,
  perfil: ALL_ROLES,
};

// Vista con la que arranca cada rol después del login.
export const DEFAULT_VIEW_BY_ROLE = {
  [ROLES.ADMIN]: 'dashboard',
  [ROLES.OPERADOR]: 'dashboard',
  [ROLES.PRESERVACION]: 'ejecuciones',
  [ROLES.OPERADOR_GRUA]: 'carga-descarga',
};

export function canAccessModule(role, moduleKey) {
  if (role === ROLES.SOPORTE) return true; // acceso total, sin excepción
  const allowed = MODULE_ACCESS[moduleKey];
  if (!allowed) return true; // módulo sin restricción declarada
  return allowed.includes(role);
}

export function getDefaultViewForRole(role) {
  return DEFAULT_VIEW_BY_ROLE[role] || 'dashboard';
}

// Para los controles de UI que hoy chequean "role === 'admin'" directo
// (en vez de pasar por canAccessModule/requireRole) — Soporte necesita
// ver los mismos botones/acciones que Admin, no solo tener el backend
// permiso sin ninguna forma de usarlo desde la pantalla.
export function hasAdminAccess(role) {
  return role === ROLES.ADMIN || role === ROLES.SOPORTE;
}

// Ningún rol actual es de solo lectura — se deja la función para no
// romper otros usos, pero la lista está vacía a propósito.
export const READ_ONLY_ROLES = [];

export function isReadOnlyRole(role) {
  return READ_ONLY_ROLES.includes(role);
}

// Roles con permiso para subir evidencias fotográficas (Recepciones,
// Despachos y Centro de Preservación). Preservación tiene poder completo
// dentro de su propia área, igual que Admin — ver /api/photos POST.
export const EVIDENCE_UPLOAD_ROLES = [ROLES.ADMIN, ROLES.OPERADOR, ROLES.PRESERVACION];

// Roles con permiso para eliminar evidencias fotográficas ya persistidas
// (ver /api/photos DELETE). Preservación puede borrar evidencias del
// Centro de Preservación con el mismo poder que Admin dentro de su área;
// Operador tiene el mismo poder dentro de Materiales/Recepciones/Despachos.
export const EVIDENCE_DELETE_ROLES = [ROLES.ADMIN, ROLES.PRESERVACION, ROLES.OPERADOR];

// Roles que pueden clasificar un material (Sí/No requiere preservación).
export const CLASSIFICATION_ROLES = [ROLES.ADMIN, ROLES.PRESERVACION];

// Roles con acceso al Protocolo Digital (crear, editar, finalizar). Las
// APIs de protocolo están bloqueadas para Operador — solo lee su propio
// dashboard operativo, nunca protocolos ni evidencias de preservación.
export const PROTOCOLO_ROLES = [ROLES.ADMIN, ROLES.PRESERVACION];

// Solo Admin puede editar el número de protocolo ya asignado y reabrir
// un protocolo finalizado.
export const PROTOCOLO_NUMERO_EDIT_ROLES = [ROLES.ADMIN];
export const PROTOCOLO_REOPEN_ROLES = [ROLES.ADMIN];

// Solo Admin puede propagar la edición de un encabezado de protocolo a
// la ficha maestra del material ("Actualizar también la ficha del material").
export const PROTOCOLO_UPDATE_MATERIAL_ROLES = [ROLES.ADMIN];

// Solo Admin puede autorizar el cierre de un protocolo que usó algún
// instrumento con la calibración vencida (bloqueado por defecto para
// cualquier otro rol, ver finalizar_protocolo_preservacion).
export const PROTOCOLO_FORZAR_CALIBRACION_ROLES = [ROLES.ADMIN];

// Admin y Preservación pueden eliminar versiones de PDF del protocolo. Si
// una versión quedó solo local por fallback sin R2, el frontend la limpia
// sin llamar a la API.
export const PROTOCOLO_PDF_DELETE_ROLES = [ROLES.ADMIN, ROLES.PRESERVACION];
export const PROTOCOLO_CORREO_DELETE_ROLES = [ROLES.ADMIN];
