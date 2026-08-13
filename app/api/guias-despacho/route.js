import { NextResponse, after } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { uploadToR2, parseDataUrl } from '@/lib/storage/r2';
import { sendWhatsAppNotification } from '@/lib/whatsapp/twilio';
import { sendPushNotification } from '@/lib/push/webpush';
import { fetchAllRows } from '@/lib/supabase/fetchAll';

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024; // 10MB — guías en PDF pesan más que una foto de evidencia

// GET: lista todas las guías a chequear (sin filtrar por quién las
// subió/tomó — es una cola compartida entre Admin/Operador, no un buzón
// personal).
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

// POST: sube una guía nueva (PDF o foto) y avisa por WhatsApp a los
// destinatarios configurados (ver lib/whatsapp/twilio.js) — el aviso es
// best-effort: si Twilio no está configurado o falla, la guía igual
// queda subida. Solo pide el/los archivo(s): los datos (N° de guía,
// camión, OC, proveedor, fechas, etc.) los completa después quien la
// toma para chequearla, no quien la sube — ver PUT en [id]/route.js.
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

    // Packing list: mismo tipo de archivo que la guía, pero opcional — no
    // todos los chequeos (ej. cambios de ubicación) tienen uno separado.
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

    // El código interno (GD-######) no se muestra acá a propósito: no
    // significa nada para quien trabaja en bodega — lo que identifica la
    // guía en este punto es quién la subió, ya que el N° de guía real
    // todavía no existe (lo completa recién quien la toma).
    const mensaje = `📋 Nueva guía para chequear, subida por ${usuario}. Entrá a Noatum ERP para tomarla y completar sus datos.`;
    // after() (no un simple "fire and forget") — en una función serverless
    // de Vercel, el proceso se puede congelar apenas se manda la respuesta,
    // cortando cualquier await pendiente (ej. la consulta a
    // push_subscriptions) antes de que termine. after() le garantiza a
    // Next.js mantener la función viva hasta que esto termine, sin
    // retrasar la respuesta que ya recibió quien subió la guía.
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
