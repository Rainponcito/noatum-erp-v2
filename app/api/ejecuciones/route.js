import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { saveEvidenciasPreservacion } from '@/lib/upload';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { diasDeFrecuencia } from '@/lib/helpers';
import { crearConCodigo } from '@/lib/server/nextCode';

// GET exige solo sesión válida: los chequeos alimentan el estado de
// preservación que ven todas las vistas (dashboard incluido).
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const supabase = getSupabaseAdmin();
    const rows = await fetchAllRows(() => supabase.from('ejecuciones').select('*').order('id', { ascending: true }));

    const ids = rows.map((r) => r.id).filter(Boolean);

    const [generalEvidence, preservacionEvidence] = await Promise.all([
      ids.length
        ? supabase.from('evidencias').select('recordId').eq('tipo', 'ejecucion').in('recordId', ids)
        : Promise.resolve({ data: [] }),
      ids.length
        ? supabase.from('evidencias_preservacion').select('preservacion_id').in('preservacion_id', ids)
        : Promise.resolve({ data: [] }),
    ]);

    const actualPhotoCountByExecution = new Map();
    for (const ev of generalEvidence.data || []) {
      actualPhotoCountByExecution.set(ev.recordId, (actualPhotoCountByExecution.get(ev.recordId) || 0) + 1);
    }
    for (const ev of preservacionEvidence.data || []) {
      actualPhotoCountByExecution.set(ev.preservacion_id, (actualPhotoCountByExecution.get(ev.preservacion_id) || 0) + 1);
    }

    const mapped = rows.map(r => {
      let actividades = [];
      if (r.actividades) {
        const str = String(r.actividades).trim();
        if (str.startsWith('[')) {
          try {
            actividades = JSON.parse(str);
          } catch (e) {
            actividades = str.split(',').map(s => s.trim()).filter(Boolean);
          }
        } else {
          actividades = str.split(',').map(s => s.trim()).filter(Boolean);
        }
      }
      return {
        ...r,
        actividades,
        fotoCount: actualPhotoCountByExecution.get(r.id) || 0,
      };
    });
    return NextResponse.json(mapped);
  } catch (err) {
    return serverError(err, 'No se pudieron obtener los chequeos de preservación.');
  }
}

export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS.ejecuciones);
  if (!auth.ok) return auth.response;
  try {
    const data = await req.json();
    const { itemId, fecha, actividades, turno, estadoCheck, observaciones, photos } = data;
    const supabase = getSupabaseAdmin();

    // Revalidación en servidor de lo que el formulario ya valida.
    if (!itemId) {
      return NextResponse.json({ error: 'Debes indicar el material del chequeo' }, { status: 400 });
    }
    if (!fecha) {
      return NextResponse.json({ error: 'La fecha del chequeo es obligatoria' }, { status: 400 });
    }
    if (!Array.isArray(actividades) || actividades.length === 0) {
      return NextResponse.json({ error: 'Debes marcar al menos una actividad realizada' }, { status: 400 });
    }
    const { data: itemExists, error: itemExistsErr } = await supabase
      .from('items')
      .select('id')
      .eq('id', itemId)
      .maybeSingle();
    if (itemExistsErr) throw new Error(itemExistsErr.message);
    if (!itemExists) {
      return NextResponse.json({ error: 'El material indicado no existe o fue eliminado' }, { status: 400 });
    }

    // Check validation settings — mismo patrón que app/api/movimientos/route.js.
    const { data: rules, error: rulesErr } = await supabase
      .from('validaciones')
      .select('id, valor, activo');
    if (rulesErr) throw new Error(rulesErr.message);
    const minPhotosRule = rules.find((r) => r.id === 'min_photos_preservacion');
    if (minPhotosRule && minPhotosRule.activo === 1) {
      const minPhotos = Number(minPhotosRule.valor) || 0;
      if (minPhotos > 0 && (!Array.isArray(photos) || photos.length < minPhotos)) {
        return NextResponse.json({ error: `Se requieren al menos ${minPhotos} foto(s) de evidencia según la configuración activa del sistema.` }, { status: 400 });
      }
    }

    // El usuario que firma el chequeo es el de la sesión, no el que diga
    // el body.
    const userDisplay = auth.user.name || auth.user.username;

    // Función de Postgres que rellena huecos (reusa el número libre más
    // bajo) — antes era MAX(id)+1 sobre una lectura de la tabla entera
    // sin paginar (PostgREST corta en 1000 filas). Ver
    // supabase/migrations/2026_numeracion_reutiliza_huecos.sql.
    const { codigo: id } = await crearConCodigo(supabase, 'siguiente_id_ejecucion', (idCandidato) =>
      supabase.from('ejecuciones').insert({
        id: idCandidato,
        itemId,
        descripcionOriginal: '',
        tagOriginal: '',
        fecha,
        protocolo: null,
        actividades: JSON.stringify(actividades || []),
        turno,
        estadoCheck,
        observaciones,
        vinculo: 'Confirmado',
        hint: '',
        fotoCount: photos ? photos.length : 0,
      })
    );

    // Retrieve item details to compute next date and get current location
    const { data: itemRows, error: itemErr } = await supabase
      .from('items')
      .select('ubicacion, frecuencia')
      .eq('id', itemId);
    if (itemErr) throw new Error(itemErr.message);
    const itemUbicacion = itemRows[0]?.ubicacion || '';
    const itemFrecuencia = itemRows[0]?.frecuencia || '';

    // itemFrecuencia guarda un NOMBRE ('MENSUAL', 'TRIMESTRAL'…), no un
    // número — parseInt() de eso da NaN y con el || 0 quedaba siempre 0.
    const freqDays = diasDeFrecuencia(itemFrecuencia);
    let proximaFecha = null;
    if (freqDays > 0) {
      const d = new Date(fecha + 'T12:00:00');
      d.setDate(d.getDate() + freqDays);
      proximaFecha = d.toISOString().slice(0, 10);
    }

    // Insert into the new preservaciones table
    const createdAt = new Date().toISOString();
    const { error: presInsertErr } = await supabase.from('preservaciones').insert({
      id,
      item_id: itemId,
      fecha,
      usuario: userDisplay,
      protocolos: (actividades || []).join(', '),
      observacion: observaciones,
      ubicacion: itemUbicacion,
      proxima_fecha: proximaFecha,
      created_at: createdAt,
    });
    if (presInsertErr) throw new Error(presInsertErr.message);

    // Save uploaded images to Cloudflare R2
    if (photos && photos.length) {
      await saveEvidenciasPreservacion(photos, id, userDisplay);
    }

    // Update or create entry in programas_preservacion
    const todayStr = new Date().toISOString().slice(0, 10);
    let status = 'En Plazo';
    if (proximaFecha) {
      const diffTime = new Date(proximaFecha + 'T12:00:00') - new Date(todayStr + 'T12:00:00');
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      if (diffDays < 0) status = 'Vencido';
      else if (diffDays <= 7) status = 'Próximo';
      else status = 'En Plazo';
    } else {
      status = 'No aplica';
    }

    const { data: progRows, error: progSelErr } = await supabase
      .from('programas_preservacion')
      .select('id')
      .eq('item_id', itemId);
    if (progSelErr) throw new Error(progSelErr.message);

    if (progRows.length > 0) {
      const { error: progUpdErr } = await supabase
        .from('programas_preservacion')
        .update({ ultima_fecha: fecha, proxima_fecha: proximaFecha, estado: status })
        .eq('item_id', itemId);
      if (progUpdErr) throw new Error(progUpdErr.message);
    } else {
      const { error: progInsErr } = await supabase.from('programas_preservacion').insert({
        item_id: itemId,
        frecuencia_dias: freqDays,
        tipo_resguardo: '',
        protocolos: (actividades || []).join(', '),
        ultima_fecha: fecha,
        proxima_fecha: proximaFecha,
        estado: status,
        activo: 1,
      });
      if (progInsErr) throw new Error(progInsErr.message);
    }

    const { data: insertedEje, error: selectErr } = await supabase
      .from('ejecuciones')
      .select('*')
      .eq('id', id)
      .single();

    let mappedEje = null;
    if (insertedEje) {
      let parsedActividades = [];
      if (insertedEje.actividades) {
        const str = String(insertedEje.actividades).trim();
        if (str.startsWith('[')) {
          try { parsedActividades = JSON.parse(str); } catch (e) { parsedActividades = str.split(',').map(s => s.trim()).filter(Boolean); }
        } else {
          parsedActividades = str.split(',').map(s => s.trim()).filter(Boolean);
        }
      }
      mappedEje = {
        ...insertedEje,
        actividades: parsedActividades
      };
    }

    return NextResponse.json({ success: true, id, ejecucion: mappedEje });
  } catch (err) {
    return serverError(err, 'No se pudo registrar el chequeo de preservación.');
  }
}
