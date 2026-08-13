import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import crypto from 'node:crypto';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES, PROTOCOLO_CORREO_DELETE_ROLES } from '@/lib/permissions';
import { getObjectBuffer, uploadToR2 } from '@/lib/storage/r2';
import { generarProtocoloPdf } from '@/lib/pdf/protocoloPdf';
import { enviarCorreoProtocolo, getMissingEmailConfig, isEmailConfigured } from '@/lib/email/mailer';

// Clave de idempotencia: protocolo + versión de PDF "base" (la última ya
// existente antes de este intento, no la que se va a generar) +
// destinatarios/cc normalizados. Dos peticiones concurrentes con los
// mismos datos calculan la MISMA clave y compiten por la misma fila de
// reserva en la base — eso es lo que de verdad evita el envío duplicado,
// no un flag en el frontend.
function buildIdempotencyKey({ protocoloId, baseVersion, destinatarios, cc }) {
  const norm = (arr) => (arr || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean).sort().join(',');
  const raw = `${protocoloId}|v${baseVersion}|${norm(destinatarios)}|${norm(cc)}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
}

export async function GET(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { data, error } = await auth.supabase
      .from('protocolo_correo_historial')
      .select('*')
      .eq('protocolo_id', id)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return NextResponse.json({ configurado: isEmailConfigured(), historial: data || [] });
  } catch (err) {
    return serverError(err);
  }
}

// Envía (o reintenta) el correo del protocolo con el PDF más reciente
// adjunto. Si el proveedor no está configurado, queda igual registrado en
// el historial en estado PENDIENTE con el motivo — nunca se marca como
// enviado si el proveedor falla o no existe.
//
// Idempotencia: antes de generar el PDF o llamar a Resend, se intenta
// insertar una fila "reservada" en estado ENVIANDO con la clave de
// idempotencia calculada. Un índice único parcial en la base (ver
// migración de atomicidad) solo permite una fila ENVIADO/ENVIANDO por
// clave — un segundo intento idéntico (doble clic, dos pestañas, dos
// usuarios) choca con esa restricción (23505) y se rechaza con 409
// antes de tocar Resend. Si el envío falla, la fila pasa a ERROR, lo
// que libera la clave y permite un reintento controlado.
export async function POST(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { destinatarios, cc, asunto } = await req.json();
    const supabase = auth.supabase;

    if (!destinatarios || !destinatarios.length) {
      return NextResponse.json({ error: 'Se requiere al menos un destinatario' }, { status: 400 });
    }

    const { data: protocolo, error: protoErr } = await supabase.from('protocolos_preservacion').select('*').eq('id', id).maybeSingle();
    if (protoErr) throw new Error(protoErr.message);
    if (!protocolo) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });

    const asuntoFinal = asunto || `Protocolo de Preservación ${protocolo.numero_protocolo} — ${protocolo.codigo_noatum || ''}`;
    const usuario = auth.user.name || auth.user.username;

    if (!isEmailConfigured()) {
      const missing = getMissingEmailConfig();
      const { data: row, error: insErr } = await supabase.from('protocolo_correo_historial').insert({
        protocolo_id: id,
        destinatarios,
        cc: cc || [],
        asunto: asuntoFinal,
        estado: 'PENDIENTE',
        mensaje_proveedor: `Proveedor de correo no configurado. Faltan variables de entorno: ${missing.join(', ')}. El correo quedó pendiente de envío.`,
        usuario,
      }).select().single();
      if (insErr) throw new Error(insErr.message);
      return NextResponse.json(row, { status: 202 });
    }

    const { data: versionesPrevias } = await supabase
      .from('protocolo_pdfs')
      .select('version, object_key')
      .eq('protocolo_id', id)
      .order('version', { ascending: false })
      .limit(1);
    const ultimoPdf = versionesPrevias?.[0] || null;
    const baseVersion = ultimoPdf?.version || 0;
    const idempotencyKey = buildIdempotencyKey({ protocoloId: id, baseVersion, destinatarios, cc });

    const { data: reserva, error: reservaErr } = await supabase
      .from('protocolo_correo_historial')
      .insert({
        protocolo_id: id,
        destinatarios,
        cc: cc || [],
        asunto: asuntoFinal,
        estado: 'ENVIANDO',
        idempotency_key: idempotencyKey,
        usuario,
      })
      .select()
      .single();

    if (reservaErr) {
      if (reservaErr.code === '23505') {
        return NextResponse.json({
          error: 'Ya hay un envío idéntico en curso o completado para este protocolo y estos destinatarios. Espera a que termine, o cambia los destinatarios si quieres forzar un envío distinto.',
          code: 'DUPLICATE_SEND',
        }, { status: 409 });
      }
      throw new Error(reservaErr.message);
    }

    try {
      const [{ data: item }, { data: instrumentos }, { data: actividades }, { data: aprobaciones }, { data: evidencias }] = await Promise.all([
        supabase.from('items').select('*').eq('id', protocolo.item_id).maybeSingle(),
        supabase.from('protocolo_instrumentos').select('*').eq('protocolo_id', id).order('orden'),
        supabase.from('protocolo_actividades').select('*').eq('protocolo_id', id).order('orden'),
        supabase.from('protocolo_aprobaciones').select('*').eq('protocolo_id', id).order('orden'),
        supabase.from('protocolo_evidencias').select('*').eq('protocolo_id', id).in('categoria', ['ANTES', 'DESPUES']),
      ]);

      let pdfBuffer;
      let pdfWarning = '';

      try {
        if (ultimoPdf?.object_key) {
          const storedPdf = await withTimeout(getObjectBuffer(ultimoPdf.object_key), 5000, 'No se pudo leer el PDF guardado a tiempo.');
          pdfBuffer = storedPdf?.buffer;
        }

        if (!pdfBuffer) {
          pdfBuffer = await withTimeout(generarProtocoloPdf({
            protocolo, item, instrumentos: instrumentos || [], actividades: actividades || [], aprobaciones: aprobaciones || [], evidencias: evidencias || [],
          }), 7000, 'No se pudo generar el PDF a tiempo.');

          const version = baseVersion + 1;
          const objectKey = `protocolo/${id}/pdf/v${version}_${protocolo.numero_protocolo}.pdf`;
          await withTimeout(uploadToR2(pdfBuffer, objectKey, 'application/pdf'), 5000, 'No se pudo guardar el PDF a tiempo.');
          await supabase.from('protocolo_pdfs').insert({ protocolo_id: id, version, object_key: objectKey, usuario });
        }
      } catch (pdfErr) {
        pdfWarning = pdfErr?.message || 'No se pudo preparar el PDF adjunto.';
      }

      if (!pdfBuffer) {
        const { data: fallo } = await supabase
          .from('protocolo_correo_historial')
          .update({ estado: 'ERROR', mensaje_proveedor: `No se envió el correo porque no se pudo preparar el PDF adjunto: ${pdfWarning}` })
          .eq('id', reserva.id)
          .select()
          .single();
        return NextResponse.json(fallo || { estado: 'ERROR', mensaje_proveedor: `No se envió el correo porque no se pudo preparar el PDF adjunto: ${pdfWarning}` });
      }

      await enviarCorreoProtocolo({
        destinatarios,
        cc,
        asunto: asuntoFinal,
        cuerpoHtml: `<p style="margin:0; font-size:14px; line-height:22px; color:#334155;">Se adjunta el protocolo de preservación <strong>${protocolo.numero_protocolo}</strong> correspondiente al material <strong>${protocolo.codigo_noatum || ''}</strong> (${item?.descripcion || ''}).</p>`,
        pdfBuffer,
        nombreArchivo: `${protocolo.numero_protocolo}.pdf`,
      });

      const { data: enviado, error: updErr } = await supabase
        .from('protocolo_correo_historial')
        .update({ estado: 'ENVIADO', mensaje_proveedor: null })
        .eq('id', reserva.id)
        .select()
        .single();
      if (updErr) throw new Error(updErr.message);
      return NextResponse.json(enviado);
    } catch (sendErr) {
      console.error('Error al enviar correo de protocolo:', sendErr);
      const mensajeSeguro = sendErr?.message || 'El envío falló. Verifica la configuración de correo e intenta nuevamente.';
      const { data: fallo } = await supabase
        .from('protocolo_correo_historial')
        .update({ estado: 'ERROR', mensaje_proveedor: mensajeSeguro })
        .eq('id', reserva.id)
        .select()
        .single();
      return NextResponse.json(fallo || { estado: 'ERROR', mensaje_proveedor: mensajeSeguro });
    }
  } catch (err) {
    return serverError(err);
  }
}

// Elimina una entrada del historial de envío de correo — solo Admin (ver
// PROTOCOLO_CORREO_DELETE_ROLES). Es un registro de auditoría, no toca el
// PDF ni el correo ya enviado, solo el rastro en la lista.
export async function DELETE(req, { params }) {
  const auth = await requireRole(PROTOCOLO_CORREO_DELETE_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const historialId = searchParams.get('historialId');
    if (!historialId) return NextResponse.json({ error: 'Falta historialId' }, { status: 400 });

    const { error } = await auth.supabase
      .from('protocolo_correo_historial')
      .delete()
      .eq('id', historialId)
      .eq('protocolo_id', id);
    if (error) throw new Error(error.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err);
  }
}
