import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES } from '@/lib/permissions';

// Detalle completo de un protocolo (cabecera + instrumentos + checklist +
// evidencias + aprobaciones), para hidratar el libro digital al abrirlo —
// reemplaza el localStorage por la fuente real de la base de datos.
export async function GET(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const supabase = auth.supabase;

    const { data: protocolo, error: protoErr } = await supabase
      .from('protocolos_preservacion')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (protoErr) throw new Error(protoErr.message);
    if (!protocolo) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });

    const [{ data: instrumentos }, { data: actividades }, { data: evidencias }, { data: aprobaciones }] = await Promise.all([
      supabase.from('protocolo_instrumentos').select('*').eq('protocolo_id', id).order('orden'),
      supabase.from('protocolo_actividades').select('*').eq('protocolo_id', id).order('orden'),
      supabase.from('protocolo_evidencias').select('*').eq('protocolo_id', id).order('created_at'),
      supabase.from('protocolo_aprobaciones').select('*').eq('protocolo_id', id).order('orden'),
    ]);

    // Miniaturas/lightbox necesitan una URL legible por el navegador — el
    // bucket es privado, así que se firma cada objectKey al vuelo (igual
    // patrón que /api/photos). Si R2 no está configurado en este entorno,
    // se devuelve la evidencia igual pero sin url (el frontend lo maneja).
    let evidenciasConUrl = evidencias || [];
    let aprobacionesConUrl = aprobaciones || [];
    if (evidenciasConUrl.length || aprobacionesConUrl.some((a) => a.firma_object_key)) {
      const { getSignedReadUrl } = await import('@/lib/storage/r2');
      evidenciasConUrl = await Promise.all(
        evidenciasConUrl.map(async (e) => {
          try {
            const url = await getSignedReadUrl(e.object_key);
            return { ...e, url };
          } catch {
            return { ...e, url: null };
          }
        })
      );
      aprobacionesConUrl = await Promise.all(
        aprobacionesConUrl.map(async (a) => {
          if (!a.firma_object_key) return { ...a, firma_url: null };
          try {
            const firma_url = await getSignedReadUrl(a.firma_object_key);
            return { ...a, firma_url };
          } catch {
            return { ...a, firma_url: null };
          }
        })
      );
    }

    return NextResponse.json({
      ...protocolo,
      instrumentos: instrumentos || [],
      actividades: actividades || [],
      evidencias: evidenciasConUrl,
      aprobaciones: aprobacionesConUrl,
    });
  } catch (err) {
    return serverError(err);
  }
}

// Autoguardado: actualiza la cabecera y, si vienen, reemplaza los arrays
// de instrumentos/actividades/aprobaciones. No permite editar protocolos
// FINALIZADOS/APROBADOS salvo que ya estén REABIERTO (solo Admin puede
// reabrir, ver /reabrir). Nunca marca "guardado" antes de que Supabase
// confirme el update — el frontend recibe el objeto ya persistido.
export async function PATCH(req, { params }) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const supabase = auth.supabase;
    const body = await req.json();

    const { data: existing, error: existingErr } = await supabase
      .from('protocolos_preservacion')
      .select('id, estado')
      .eq('id', id)
      .maybeSingle();
    if (existingErr) throw new Error(existingErr.message);
    if (!existing) return NextResponse.json({ error: 'Protocolo no encontrado' }, { status: 404 });

    if (['FINALIZADO', 'APROBADO'].includes(existing.estado)) {
      return NextResponse.json({ error: 'Este protocolo ya está finalizado. Un Administrador debe reabrirlo antes de poder editarlo.' }, { status: 409 });
    }

    const now = new Date();
    const updatePayload = { updated_at: now.toISOString(), usuario_actualizacion: auth.user.name || auth.user.username, autoguardado_en: now.toISOString() };

    const camposPermitidos = ['datos_generales', 'identificacion', 'condiciones_almacenamiento', 'observaciones', 'estado'];
    for (const campo of camposPermitidos) {
      if (body[campo] !== undefined) updatePayload[campo] = body[campo];
    }
    // El estado solo puede avanzar a EN_PROCESO desde acá; FINALIZADO se
    // hace por el endpoint dedicado (que valida y escribe en ejecuciones).
    if (updatePayload.estado && !['BORRADOR', 'EN_PROCESO'].includes(updatePayload.estado)) {
      delete updatePayload.estado;
    }

    const { data: protocolo, error: updateErr } = await supabase
      .from('protocolos_preservacion')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();
    if (updateErr) throw new Error(updateErr.message);

    // Reemplazo de instrumentos (borra y reinserta — son pocos por
    // protocolo y así se evita reconciliar diffs de UUIDs client-side).
    if (Array.isArray(body.instrumentos)) {
      const { error: delErr } = await supabase.from('protocolo_instrumentos').delete().eq('protocolo_id', id);
      if (delErr) throw new Error(delErr.message);
      if (body.instrumentos.length) {
        const { error: insErr } = await supabase.from('protocolo_instrumentos').insert(
          body.instrumentos.map((inst, idx) => ({
            protocolo_id: id,
            aplica: inst.aplica !== false,
            instrumento: inst.instrumento || null,
            marca: inst.marca || null,
            serie: inst.serie || null,
            modelo: inst.modelo || null,
            certificado: inst.certificado || null,
            fecha_vencimiento_calibracion: inst.fecha_vencimiento_calibracion || null,
            instrumento_catalogo_id: inst.instrumento_catalogo_id || null,
            orden: idx,
          }))
        );
        if (insErr) throw new Error(insErr.message);
      }
    }

    // Actualización de actividades por id (no se borran/reinsertan porque
    // las evidencias por actividad referencian su id).
    if (Array.isArray(body.actividades)) {
      for (const act of body.actividades) {
        if (!act.id) continue;
        const { error: actUpdErr } = await supabase
          .from('protocolo_actividades')
          .update({
            cumple: act.cumple || null,
            valor: act.valor || null,
            observacion: act.observacion || null,
            responsable: act.responsable || null,
            fecha_hora: act.fechaHora || null,
            updated_at: now.toISOString(),
          })
          .eq('id', act.id)
          .eq('protocolo_id', id);
        if (actUpdErr) throw new Error(actUpdErr.message);
      }
    }

    // Upsert por rol (nunca delete+insert): así el nombre/fecha de texto se
    // puede seguir autoguardando sin pisar la firma trazada a mano que ya
    // se haya guardado para ese rol vía /api/protocolos/[id]/firmas.
    if (Array.isArray(body.aprobaciones)) {
      for (const [idx, f] of body.aprobaciones.entries()) {
        if (!f.rol) continue;
        const { data: existente, error: existenteErr } = await supabase
          .from('protocolo_aprobaciones')
          .select('id')
          .eq('protocolo_id', id)
          .eq('rol', f.rol)
          .maybeSingle();
        if (existenteErr) throw new Error(existenteErr.message);

        if (existente) {
          const { error: updAprErr } = await supabase
            .from('protocolo_aprobaciones')
            .update({ nombre: f.nombre || null, fecha: f.fecha || null, orden: idx })
            .eq('id', existente.id);
          if (updAprErr) throw new Error(updAprErr.message);
        } else {
          const { error: insAprErr } = await supabase
            .from('protocolo_aprobaciones')
            .insert({ protocolo_id: id, rol: f.rol, nombre: f.nombre || null, fecha: f.fecha || null, orden: idx });
          if (insAprErr) throw new Error(insAprErr.message);
        }
      }
    }

    return NextResponse.json(protocolo);
  } catch (err) {
    return serverError(err);
  }
}
