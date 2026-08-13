import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Configuración de destinatarios de WhatsApp (whatsapp_configuracion) —
// solo Admin la ve/edita, mismo criterio que el resto de Administración.
// Las credenciales de Twilio en sí (secretas) viven en variables de
// entorno, nunca acá — ver lib/whatsapp/twilio.js.
export async function GET() {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { data, error } = await auth.supabase.from('whatsapp_configuracion').select('*').limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    return NextResponse.json(data || { destinatarios: [], activo: true });
  } catch (err) {
    return serverError(err, 'No se pudo obtener la configuración de WhatsApp.');
  }
}

export async function PUT(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const destinatarios = Array.isArray(body?.destinatarios)
      ? body.destinatarios.map((n) => String(n).trim()).filter(Boolean)
      : [];
    const activo = body?.activo !== false;

    const { data: existing } = await auth.supabase.from('whatsapp_configuracion').select('id').limit(1).maybeSingle();

    const { data, error } = existing
      ? await auth.supabase.from('whatsapp_configuracion').update({ destinatarios, activo, updated_at: new Date().toISOString() }).eq('id', existing.id).select('*').single()
      : await auth.supabase.from('whatsapp_configuracion').insert({ destinatarios, activo }).select('*').single();
    if (error) throw new Error(error.message);

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo guardar la configuración de WhatsApp.');
  }
}
