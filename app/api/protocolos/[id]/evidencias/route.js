import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES, EVIDENCE_DELETE_ROLES } from '@/lib/permissions';
import { uploadToR2, parseDataUrl, getSignedReadUrl } from '@/lib/storage/r2';

// Sube una evidencia (Antes/Durante/Después/Actividad/Documento) de un
// protocolo a Cloudflare R2 y la registra en protocolo_evidencias.
export async function POST(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { categoria, actividadId, data, nombreArchivo } = await req.json();

    const categoriasValidas = ['ANTES', 'DURANTE', 'DESPUES', 'ACTIVIDAD', 'DOCUMENTO'];
    if (!categoriasValidas.includes(categoria)) {
      return NextResponse.json({ error: 'Categoría de evidencia inválida' }, { status: 400 });
    }
    if (!data) return NextResponse.json({ error: 'Falta el contenido del archivo' }, { status: 400 });

    const parsed = parseDataUrl(data);
    if (!parsed) return NextResponse.json({ error: 'Formato de archivo inválido' }, { status: 400 });

    const limitBytes = 8 * 1024 * 1024;
    if (parsed.buffer.length > limitBytes) {
      return NextResponse.json({ error: 'El archivo excede el límite de 8MB' }, { status: 400 });
    }

    const ext = parsed.mimeType.split('/')[1] || 'jpg';
    const fileName = nombreArchivo || `${Date.now()}.${ext}`;
    const objectKey = `protocolo/${id}/${categoria.toLowerCase()}/${Date.now()}_${fileName}`;

    await uploadToR2(parsed.buffer, objectKey, parsed.mimeType);

    const { data: evidencia, error: insertErr } = await auth.supabase
      .from('protocolo_evidencias')
      .insert({
        protocolo_id: id,
        actividad_id: actividadId || null,
        categoria,
        object_key: objectKey,
        nombre_archivo: fileName,
        usuario: auth.user.name || auth.user.username,
      })
      .select()
      .single();
    if (insertErr) throw new Error(insertErr.message);

    let url = null;
    try {
      url = await getSignedReadUrl(objectKey);
    } catch {
      url = null;
    }

    return NextResponse.json({ ...evidencia, url }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req) {
  const auth = await requireRole(EVIDENCE_DELETE_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const evidenciaId = searchParams.get('evidenciaId');
    if (!evidenciaId) return NextResponse.json({ error: 'Falta evidenciaId' }, { status: 400 });

    const { error } = await auth.supabase.from('protocolo_evidencias').delete().eq('id', evidenciaId);
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err);
  }
}
