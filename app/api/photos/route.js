import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { savePhotos } from '@/lib/upload';
import { EVIDENCE_UPLOAD_ROLES, EVIDENCE_DELETE_ROLES } from '@/lib/permissions';

// tabla con el contador fotoCount para cada tipo de evidencia
const FOTO_COUNT_TABLE_BY_TIPO = {
  movimiento: 'movimientos',
  ejecucion: 'ejecuciones',
  item: 'items',
  guia: 'guias_despacho',
};

export async function GET(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const tipo = searchParams.get('tipo');
    const recordId = searchParams.get('recordId');
    const supabase = auth.supabase;

    const { data: rows, error: rowsErr } = await supabase
      .from('evidencias')
      .select('id, ruta, nombre, tipo, recordId, usuario, fecha')
      .eq('tipo', tipo)
      .eq('recordId', recordId)
      .order('id', { ascending: true });
    if (rowsErr) throw new Error(rowsErr.message);

    let presRows = [];
    if (tipo === 'ejecucion') {
      const { data, error: presErr } = await supabase
        .from('evidencias_preservacion')
        .select('id, ruta, nombre, preservacion_id')
        .eq('preservacion_id', recordId)
        .order('id', { ascending: true });
      if (presErr) throw new Error(presErr.message);
      presRows = data || [];
    }

    const allStoredRows = [...(rows || []), ...presRows];
    if (allStoredRows.length > 0) {
      const { getSignedReadUrl } = await import('@/lib/storage/r2');
      const processedRows = await Promise.all(
        allStoredRows.map(async (r) => {
          let url = r.ruta;
          try {
            if (url && !url.startsWith('http://') && !url.startsWith('https://')) {
              url = await getSignedReadUrl(url);
            }
          } catch {
            url = null;
          }
          return { ...r, ruta: url };
        })
      );
      return NextResponse.json(processedRows.filter((r) => r.ruta));
    }

    // tabla legado, fotos en base64
    const { data: legacyRows, error: legacyErr } = await supabase
      .from('fotos')
      .select('data')
      .eq('tipo', tipo)
      .eq('recordId', recordId)
      .order('indice', { ascending: true });
    if (legacyErr) throw new Error(legacyErr.message);
    return NextResponse.json(legacyRows.map((r, i) => ({ id: `legacy_${i}`, ruta: r.data })));
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(req) {
  const auth = await requireRole(EVIDENCE_UPLOAD_ROLES);
  if (!auth.ok) return auth.response;
  try {
    const supabase = auth.supabase;
    const { tipo, recordId, data } = await req.json();
    // el usuario sale de la sesión, no del body — que nadie firme evidencia con otro nombre
    const usuario = auth.user.name || auth.user.username;
    if (!data) {
      return NextResponse.json({ error: 'Falta el contenido de la foto' }, { status: 400 });
    }

    const limitBytes = 5 * 1024 * 1024;
    const approximateBytes = (data.length * 3) / 4;
    if (approximateBytes > limitBytes) {
      return NextResponse.json({ error: 'La imagen excede el límite de 5MB' }, { status: 400 });
    }

    const { parseDataUrl } = await import('@/lib/storage/r2');
    const parsed = parseDataUrl(data);
    if (!parsed) {
      return NextResponse.json({ error: 'Formato de imagen inválido' }, { status: 400 });
    }
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(parsed.mimeType.toLowerCase())) {
      return NextResponse.json({ error: 'Tipo de archivo no permitido (solo JPEG, PNG, WEBP)' }, { status: 400 });
    }

    const { count: currentCount, error: countErr } = await supabase
      .from('evidencias')
      .select('*', { count: 'exact', head: true })
      .eq('tipo', tipo)
      .eq('recordId', recordId);

    if (!countErr && currentCount >= 15) {
      return NextResponse.json({ error: 'Límite máximo de 15 fotos por recepción alcanzado' }, { status: 400 });
    }

    // TODO: esta subida en base64 es temporal, debería ser URL PUT firmada directo desde el navegador
    await savePhotos([data], tipo, recordId, usuario || 'sistema');

    const { count: realCount, error: realCountErr } = await supabase
      .from('evidencias')
      .select('*', { count: 'exact', head: true })
      .eq('tipo', tipo)
      .eq('recordId', recordId);

    const fotoCountTable = FOTO_COUNT_TABLE_BY_TIPO[tipo];
    if (!realCountErr && fotoCountTable) {
      const countVal = Math.max(0, realCount || 0);
      await supabase
        .from(fotoCountTable)
        .update({ fotoCount: countVal })
        .eq('id', recordId);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req) {
  const auth = await requireRole(EVIDENCE_DELETE_ROLES);
  if (!auth.ok) return auth.response;
  try {
    const supabase = auth.supabase;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const tipo = searchParams.get('tipo');
    const recordId = searchParams.get('recordId');

    if (!id && !(tipo && recordId)) {
      return NextResponse.json({ error: 'Falta el id de la evidencia o tipo/recordId' }, { status: 400 });
    }

    if (!id && tipo === 'ejecucion') {
      const { data: generalRows, error: generalErr } = await supabase
        .from('evidencias')
        .select('id, ruta')
        .eq('tipo', tipo)
        .eq('recordId', recordId);
      if (generalErr) throw new Error(generalErr.message);

      const { data: presRows, error: presErr } = await supabase
        .from('evidencias_preservacion')
        .select('id, ruta')
        .eq('preservacion_id', recordId);
      if (presErr) throw new Error(presErr.message);

      const { deleteFromR2 } = await import('@/lib/storage/r2');
      for (const row of [...(generalRows || []), ...(presRows || [])]) {
        if (!row.ruta) continue;
        let resolvedKey = row.ruta;
        if (resolvedKey.startsWith('http://') || resolvedKey.startsWith('https://')) {
          try {
            const urlObj = new URL(resolvedKey);
            resolvedKey = urlObj.pathname.split('/').filter(Boolean).join('/');
          } catch {}
        }
        try { await deleteFromR2(resolvedKey); } catch {}
      }

      await supabase.from('evidencias').delete().eq('tipo', tipo).eq('recordId', recordId);
      await supabase.from('evidencias_preservacion').delete().eq('preservacion_id', recordId);
      await supabase.from('ejecuciones').update({ fotoCount: 0 }).eq('id', recordId);

      return NextResponse.json({ success: true });
    }

    // preservacion vive en evidencias_preservacion, el resto en evidencias
    const { data: evidenciaGeneral, error: fetchErr } = await supabase
      .from('evidencias')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw new Error(fetchErr.message);

    const { data: evidenciaPreservacion, error: fetchPresErr } = evidenciaGeneral ? { data: null, error: null } : await supabase
      .from('evidencias_preservacion')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (fetchPresErr) throw new Error(fetchPresErr.message);

    if (!evidenciaGeneral && !evidenciaPreservacion) {
      return NextResponse.json({ error: 'Evidencia no encontrada' }, { status: 404 });
    }

    const evidencia = evidenciaGeneral || {
      ...evidenciaPreservacion,
      tipo: 'ejecucion',
      recordId: evidenciaPreservacion.preservacion_id,
    };

    if (!FOTO_COUNT_TABLE_BY_TIPO[evidencia.tipo]) {
      return NextResponse.json({ error: 'Acceso denegado: Tipo de evidencia no soportado' }, { status: 400 });
    }

    const { deleteFromR2 } = await import('@/lib/storage/r2');
    const objectKey = evidencia.ruta;

    // por si la ruta guardada es una URL completa legacy
    let resolvedKey = objectKey;
    if (objectKey.startsWith('http://') || objectKey.startsWith('https://')) {
      try {
        const urlObj = new URL(objectKey);
        const pathParts = urlObj.pathname.split('/').filter(Boolean);
        resolvedKey = pathParts.join('/');
      } catch (err) {
        console.error('Error al parsear URL legacy:', err);
      }
    }

    // recién borramos la fila si R2 borró bien
    await deleteFromR2(resolvedKey);

    const { error: deleteErr } = await supabase
      .from(evidenciaGeneral ? 'evidencias' : 'evidencias_preservacion')
      .delete()
      .eq('id', id);
    if (deleteErr) throw new Error(deleteErr.message);

    const { count: generalCount, error: generalCountErr } = await supabase
      .from('evidencias')
      .select('*', { count: 'exact', head: true })
      .eq('tipo', evidencia.tipo)
      .eq('recordId', evidencia.recordId);

    let presCount = 0;
    let presCountErr = null;
    if (evidencia.tipo === 'ejecucion') {
      const result = await supabase
        .from('evidencias_preservacion')
        .select('*', { count: 'exact', head: true })
        .eq('preservacion_id', evidencia.recordId);
      presCount = result.count || 0;
      presCountErr = result.error;
    }

    const fotoCountTable = FOTO_COUNT_TABLE_BY_TIPO[evidencia.tipo];
    if (!generalCountErr && !presCountErr && fotoCountTable) {
      const countVal = Math.max(0, (generalCount || 0) + presCount);
      await supabase
        .from(fotoCountTable)
        .update({ fotoCount: countVal })
        .eq('id', evidencia.recordId);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err);
  }
}


