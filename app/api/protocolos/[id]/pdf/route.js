import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES, PROTOCOLO_PDF_DELETE_ROLES } from '@/lib/permissions';
import { uploadToR2, getSignedReadUrl, getPublicObjectUrl, deleteFromR2 } from '@/lib/storage/r2';
import { generarProtocoloPdf } from '@/lib/pdf/protocoloPdf';

// Lista las versiones de PDF ya generadas para un protocolo.
export async function GET(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { data, error } = await auth.supabase
      .from('protocolo_pdfs')
      .select('*')
      .eq('protocolo_id', id)
      .order('version', { ascending: false });
    if (error) throw new Error(error.message);

    if (!data?.length) return NextResponse.json([]);
    const withUrl = await Promise.all(
      data.map(async (row) => {
        try {
          return { ...row, url: await getSignedReadUrl(row.object_key) };
        } catch {
          return { ...row, url: getPublicObjectUrl(row.object_key) };
        }
      })
    );
    return NextResponse.json(withUrl);
  } catch (err) {
    return serverError(err);
  }
}

// Genera (o regenera, como nueva versión) el PDF real del protocolo en el
// servidor y lo sube a R2. No captura HTML: arma el documento con pdf-lib.
export async function POST(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const supabase = auth.supabase;

    const { data: protocolo, error: protoErr } = await supabase.from('protocolos_preservacion').select('*').eq('id', id).maybeSingle();
    if (protoErr) throw new Error(protoErr.message);
    if (!protocolo) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });

    const [{ data: item }, { data: instrumentos }, { data: actividades }, { data: aprobaciones }, { data: evidencias }, { data: versiones }] = await Promise.all([
      supabase.from('items').select('*').eq('id', protocolo.item_id).maybeSingle(),
      supabase.from('protocolo_instrumentos').select('*').eq('protocolo_id', id).order('orden'),
      supabase.from('protocolo_actividades').select('*').eq('protocolo_id', id).order('orden'),
      supabase.from('protocolo_aprobaciones').select('*').eq('protocolo_id', id).order('orden'),
      supabase.from('protocolo_evidencias').select('*').eq('protocolo_id', id).in('categoria', ['ANTES', 'DESPUES']),
      supabase.from('protocolo_pdfs').select('version').eq('protocolo_id', id).order('version', { ascending: false }).limit(1),
    ]);

    const pdfBuffer = await generarProtocoloPdf({
      protocolo, item, instrumentos: instrumentos || [], actividades: actividades || [], aprobaciones: aprobaciones || [], evidencias: evidencias || [],
    });

    const version = (versiones?.[0]?.version || 0) + 1;
    const safeNumero = String(protocolo.numero_protocolo || `protocolo_${id}`).replace(/[\\/:*?"<>|#%&{}$!'@+=`]/g, '-');
    const objectKey = `protocolo/${id}/pdf/v${version}_${safeNumero}.pdf`;

    let publicUrl = null;
    let pdfRow = null;
    try {
      publicUrl = await uploadToR2(pdfBuffer, objectKey, 'application/pdf');

      const { data, error: pdfInsertErr } = await supabase
        .from('protocolo_pdfs')
        .insert({ protocolo_id: id, version, object_key: objectKey, usuario: auth.user.name || auth.user.username })
        .select()
        .single();
      if (pdfInsertErr) throw new Error(pdfInsertErr.message);
      pdfRow = data;
    } catch (storageErr) {
      // Si el PDF sí se pudo construir pero falló R2 o el registro de la
      // versión, igual devolvemos una descarga directa para no bloquear la
      // operación en terreno. No queda versionado hasta corregir storage/DB.
      return NextResponse.json({
        id: `local_${Date.now()}`,
        protocolo_id: id,
        version,
        object_key: null,
        usuario: auth.user.name || auth.user.username,
        created_at: new Date().toISOString(),
        persisted: false,
        url: `data:application/pdf;base64,${pdfBuffer.toString('base64')}`,
        warning: 'PDF generado sin guardar versión en R2.',
      }, { status: 201 });
    }

    // El frontend descarga el PDF apenas se genera (flujo automático:
    // guardar → generar → descargar → enviar → guardar copia → éxito), así
    // que la URL firmada viaja en la misma respuesta — sin esto habría que
    // pedirla aparte con un segundo viaje a /pdf (GET) antes de poder
    // descargar.
    let url = publicUrl || null;
    try {
      url = await getSignedReadUrl(objectKey);
    } catch {
      // Si falla la URL firmada, usamos la URL pública devuelta por R2 para
      // no completar la generación sin descarga visible para el usuario.
    }

    return NextResponse.json({ ...pdfRow, persisted: true, url }, { status: 201 });
  } catch (err) {
    return serverError(err, `No se pudo generar el PDF: ${err?.message || 'error desconocido'}`);
  }
}

// Elimina una versión de PDF ya generada (ver PROTOCOLO_PDF_DELETE_ROLES).
// Borra tanto el objeto en R2 como la fila en
// protocolo_pdfs; si el objeto ya no existe en R2 igual se limpia la fila,
// para no dejar entradas huérfanas en la lista de versiones.
export async function DELETE(req, { params }) {
  const auth = await requireRole(PROTOCOLO_PDF_DELETE_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const pdfId = searchParams.get('pdfId');
    if (!pdfId) return NextResponse.json({ error: 'Falta pdfId' }, { status: 400 });

    const { data: pdfRow, error: fetchErr } = await auth.supabase
      .from('protocolo_pdfs')
      .select('id, object_key')
      .eq('id', pdfId)
      .eq('protocolo_id', id)
      .maybeSingle();
    if (fetchErr) throw new Error(fetchErr.message);
    if (!pdfRow) return NextResponse.json({ error: 'Versión de PDF no encontrada' }, { status: 404 });

    if (pdfRow.object_key) {
      try {
        await deleteFromR2(pdfRow.object_key);
      } catch (r2Err) {
        console.error('No se pudo eliminar el objeto de R2 (se elimina igual el registro):', r2Err);
      }
    }

    const { error: delErr } = await auth.supabase.from('protocolo_pdfs').delete().eq('id', pdfId);
    if (delErr) throw new Error(delErr.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err);
  }
}
