import { nowChile } from '@/lib/helpers';

// Bitácora de Auditoría (tabla `auditoria`, admin-only). Compartido entre
// validaciones y movimientos para no duplicar el insert.
export async function registrarAuditoria(supabase, usuario, accion, detalle) {
  const { fecha, hora } = nowChile();
  const { error } = await supabase
    .from('auditoria')
    .insert({ fechaHora: `${fecha} ${hora}`, usuario, accion, detalle });
  if (error) throw error;
}
