import { NextResponse, after } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { uploadToR2, parseDataUrl } from '@/lib/storage/r2';
import { sendWhatsAppNotification } from '@/lib/whatsapp/twilio';
import { sendPushNotification } from '@/lib/push/webpush';
import { fetchAllRows } from '@/lib/supabase/fetchAll';

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024; // guías en PDF pesan más que una foto

// cola compartida entre Admin/Operador, no filtra por quién subió/tomó cada una
export async function GET() {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const data = await fetchAllRows(() => auth.supabase
      .from('guias_despacho')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true }));
    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudieron obtener las guías a chequear.');
  }
}

// el aviso por WhatsApp es best-effort, si falla la guía igual queda subida.
// solo pide el archivo, los datos los completa después quien la toma (ver [id]/route.js)
export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { nombreArchivo, data, plNombreArchivo, plData } = await req.json();
    if (!data) {
      return NextResponse.json({ error: 'Falta el archivo de la guía' }, { status: 400 });
    }

    const approximateBytes = (data.length * 3) / 4;
    if (approximateBytes > MAX_BYTES) {
      return NextResponse.json({ error: 'El archivo excede el límite de 10MB' }, { status: 400 });
    }

    const parsed = parseDataUrl(data);
    if (!parsed) {
      return NextResponse.json({ error: 'Formato de archivo inválido' }, { status: 400 });
    }
    if (!ALLOWED_TYPES.includes(parsed.mimeType.toLowerCase())) {
      return NextResponse.json({ error: 'Tipo de archivo no permitido (solo PDF, JPEG, PNG, WEBP)' }, { status: 400 });
    }

    // packing list es opcional, no todos los chequeos tienen uno separado
    let plParsed = null;
    if (plData) {
      const plApproxBytes = (plData.length * 3) / 4;
      if (plApproxBytes > MAX_BYTES) {
        return NextResponse.json({ error: 'El packing list excede el límite de 10MB' }, { status: 400 });
      }
      plParsed = parseDataUrl(plData);
      if (!plParsed) {
        return NextResponse.json({ error: 'Formato de archivo de packing list inválido' }, { status: 400 });
      }
      if (!ALLOWED_TYPES.includes(plParsed.mimeType.toLowerCase())) {
        return NextResponse.json({ error: 'Tipo de archivo de packing list no permitido (solo PDF, JPEG, PNG, WEBP)' }, { status: 400 });
      }
    }

    const usuario = auth.user.name || auth.user.username;
    const safeName = String(nombreArchivo || `guia.${parsed.mimeType.split('/')[1] || 'bin'}`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `guias-despacho/${Date.now()}_${safeName}`;

    await uploadToR2(parsed.buffer, objectKey, parsed.mimeType);

    let plSafeName = null;
    let plObjectKey = null;
    if (plParsed) {
      plSafeName = String(plNombreArchivo || `packing-list.${plParsed.mimeType.split('/')[1] || 'bin'}`).replace(/[^a-zA-Z0-9._-]/g, '_');
      plObjectKey = `guias-despacho/${Date.now()}_pl_${plSafeName}`;
      await uploadToR2(plParsed.buffer, plObjectKey, plParsed.mimeType);
    }

    const { data: guia, error } = await auth.supabase
      .from('guias_despacho')
      .insert({
        nombre_archivo: safeName,
        object_key: objectKey,
        mime_type: parsed.mimeType,
        pl_nombre_archivo: plSafeName,
        pl_object_key: plObjectKey,
        pl_mime_type: plParsed?.mimeType || null,
        subido_por: usuario,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    const mensaje = `📋 Nueva guía para chequear, subida por ${usuario}. Entra a Noatum ERP para tomarla y completar sus datos.`;
    // after() y no fire-and-forget: en Vercel el proceso se puede congelar apenas
    // sale la respuesta, cortando el await de la notificación a mitad de camino
    after(() => {
      sendPushNotification(mensaje, { title: 'Guía nueva para chequear', url: '/' })
        .catch((err) => console.error('[guias-despacho] Error notificando por push:', err.message));
      sendWhatsAppNotification(mensaje)
        .catch((err) => console.error('[guias-despacho] Error notificando por WhatsApp:', err.message));
    });

    return NextResponse.json(guia);
  } catch (err) {
    return serverError(err, 'No se pudo subir la guía.');
  }
}
