import { nowChile } from '@/lib/helpers';

// Registra una línea en la bitácora de Auditoría (tabla `auditoria`,
// visible en components/business/AuditoriaView.jsx, admin-only).
// Extraído de app/api/validaciones/route.js para reusarlo también desde
// movimientos (editar/eliminar), en vez de duplicar el mismo insert.
export async function registrarAuditoria(supabase, usuario, accion, detalle) {
  const { fecha, hora } = nowChile();
  const { error } = await supabase
    .from('auditoria')
    .insert({ fechaHora: `${fecha} ${hora}`, usuario, accion, detalle });
  if (error) throw error;
}
