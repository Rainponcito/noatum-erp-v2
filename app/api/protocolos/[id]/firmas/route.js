import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES } from '@/lib/permissions';
import { uploadToR2, parseDataUrl, getSignedReadUrl, deleteFromR2 } from '@/lib/storage/r2';

const ROLES_FIRMA_VALIDOS = ['Técnico Noatum', 'Supervisor Noatum', 'Toma de conocimiento (cliente)'];

function slugifyRol(rol) {
  return String(rol)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Guarda una firma trazada a mano (dedo/mouse, PNG desde un <canvas>) para
// un rol del protocolo. No se guarda como una evidencia más — es su propio
// campo en protocolo_aprobaciones, para no mezclarla con las categorías de
// evidencia fotográfica (Antes/Durante/Después/Actividad/Documento).
export async function POST(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { rol, nombre, fecha, data } = await req.json();

    if (!rol || !ROLES_FIRMA_VALIDOS.includes(rol)) {
      return NextResponse.json({ error: 'Rol de firma inválido' }, { status: 400 });
    }
    if (!data) return NextResponse.json({ error: 'Falta la imagen de la firma' }, { status: 400 });

    const parsed = parseDataUrl(data);
    if (!parsed) return NextResponse.json({ error: 'Formato de firma inválido' }, { status: 400 });

    const limitBytes = 2 * 1024 * 1024;
    if (parsed.buffer.length > limitBytes) {
      return NextResponse.json({ error: 'La firma excede el límite de 2MB' }, { status: 400 });
    }

    const supabase = auth.supabase;

    const { data: protocolo, error: protoErr } = await supabase
      .from('protocolos_preservacion')
      .select('id, estado')
      .eq('id', id)
      .maybeSingle();
    if (protoErr) throw new Error(protoErr.message);
    if (!protocolo) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });
    if (['FINALIZADO', 'APROBADO'].includes(protocolo.estado)) {
      return NextResponse.json({ error: 'Este protocolo ya está finalizado. Un Administrador debe reabrirlo antes de poder volver a firmar.' }, { status: 409 });
    }

    const objectKey = `protocolo/${id}/firmas/${slugifyRol(rol)}_${Date.now()}.png`;
    await uploadToR2(parsed.buffer, objectKey, 'image/png');

    const now = new Date();

    const { data: existente, error: existenteErr } = await supabase
      .from('protocolo_aprobaciones')
      .select('id, orden')
      .eq('protocolo_id', id)
      .eq('rol', rol)
      .maybeSingle();
    if (existenteErr) throw new Error(existenteErr.message);

    let aprobacion;
    if (existente) {
      const { data: updated, error: updErr } = await supabase
        .from('protocolo_aprobaciones')
        .update({
          nombre: nombre || null,
          fecha: fecha || now.toISOString().slice(0, 10),
          firma_object_key: objectKey,
          firmado_en: now.toISOString(),
        })
        .eq('id', existente.id)
        .select()
        .single();
      if (updErr) throw new Error(updErr.message);
      aprobacion = updated;
    } else {
      const orden = ROLES_FIRMA_VALIDOS.indexOf(rol);
      const { data: inserted, error: insErr } = await supabase
        .from('protocolo_aprobaciones')
        .insert({
          protocolo_id: id,
          rol,
          nombre: nombre || null,
          fecha: fecha || now.toISOString().slice(0, 10),
          firma_object_key: objectKey,
          firmado_en: now.toISOString(),
          orden: orden >= 0 ? orden : 99,
        })
        .select()
        .single();
      if (insErr) throw new Error(insErr.message);
      aprobacion = inserted;
    }

    let firma_url = null;
    try {
      firma_url = await getSignedReadUrl(objectKey);
    } catch {
      firma_url = null;
    }

    return NextResponse.json({ ...aprobacion, firma_url });
  } catch (err) {
    return serverError(err);
  }
}

// Borra la firma guardada de un rol ("Borrar firma" en el frontend) — a
// diferencia de "Reemplazar" (que sube una nueva encima), esto vuelve el
// rol al estado sin firmar. Se borra también el PNG en R2 para no dejar
// archivos huérfanos.
export async function DELETE(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const rol = searchParams.get('rol');

    if (!rol || !ROLES_FIRMA_VALIDOS.includes(rol)) {
      return NextResponse.json({ error: 'Rol de firma inválido' }, { status: 400 });
    }

    const supabase = auth.supabase;

    const { data: protocolo, error: protoErr } = await supabase
      .from('protocolos_preservacion')
      .select('id, estado')
      .eq('id', id)
      .maybeSingle();
    if (protoErr) throw new Error(protoErr.message);
    if (!protocolo) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });
    if (['FINALIZADO', 'APROBADO'].includes(protocolo.estado)) {
      return NextResponse.json({ error: 'Este protocolo ya está finalizado. Un Administrador debe reabrirlo antes de poder modificar firmas.' }, { status: 409 });
    }

    const { data: existente, error: existenteErr } = await supabase
      .from('protocolo_aprobaciones')
      .select('id, firma_object_key')
      .eq('protocolo_id', id)
      .eq('rol', rol)
      .maybeSingle();
    if (existenteErr) throw new Error(existenteErr.message);
    if (!existente) return NextResponse.json({ success: true });

    if (existente.firma_object_key) {
      try { await deleteFromR2(existente.firma_object_key); } catch { /* fila igual se limpia aunque falle el borrado en R2 */ }
    }

    const { data: updated, error: updErr } = await supabase
      .from('protocolo_aprobaciones')
      .update({ firma_object_key: null, firmado_en: null })
      .eq('id', existente.id)
      .select()
      .single();
    if (updErr) throw new Error(updErr.message);

    return NextResponse.json({ ...updated, firma_url: null });
  } catch (err) {
    return serverError(err);
  }
}
