import { NextResponse } from 'next/server';
import { serverError } from '@/lib/apiError';
import { requireRole } from '@/lib/auth/requireRole';
import { PROTOCOLO_ROLES } from '@/lib/permissions';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile } from '@/lib/helpers';

// Centro de Preservación: listado de protocolos, con filtros opcionales
// por material/estado. Bloqueado para Operador (401/403 reales, no solo
// botones ocultos en el frontend).
export async function GET(req) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const itemId = searchParams.get('itemId');
    const estado = searchParams.get('estado');
    const estados = estado ? estado.split(',').map((s) => s.trim()).filter(Boolean) : [];

    const buildQuery = () => {
      let query = auth.supabase.from('protocolos_preservacion').select('*').order('created_at', { ascending: false }).order('id', { ascending: true });
      if (itemId) query = query.eq('item_id', itemId);
      if (estados.length === 1) query = query.eq('estado', estados[0]);
      else if (estados.length > 1) query = query.in('estado', estados);
      return query;
    };

    const data = await fetchAllRows(buildQuery);
    return NextResponse.json(data || []);
  } catch (err) {
    return serverError(err);
  }
}

// Crea un protocolo en estado BORRADOR para un material, con número
// autogenerado en la base de datos (seguro ante concurrencia — nunca se
// calcula en el frontend). Precarga los encabezados desde la ficha del
// material y la recepción más reciente.
export async function POST(req) {
  const auth = await requireRole(PROTOCOLO_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { itemId } = await req.json();
    if (!itemId) {
      return NextResponse.json({ error: 'Falta itemId' }, { status: 400 });
    }

    const supabase = auth.supabase;
    const { data: item, error: itemErr } = await supabase
      .from('items')
      .select('*')
      .eq('id', itemId)
      .maybeSingle();
    if (itemErr) throw new Error(itemErr.message);
    if (!item) return NextResponse.json({ error: 'Material no encontrado' }, { status: 404 });

    const { data: numeroRow, error: numeroErr } = await supabase.rpc('siguiente_numero_protocolo');
    if (numeroErr) throw new Error(numeroErr.message);

    const { fecha, hora } = nowChile();

    const { data: protocolo, error: insertErr } = await supabase
      .from('protocolos_preservacion')
      .insert({
        numero_protocolo: numeroRow,
        item_id: itemId,
        estado: 'BORRADOR',
        codigo_noatum: item.codigoNoatum || null,
        tag: item.tag || null,
        item_code: item.itemCode || null,
        proveedor: item.proveedor || null,
        ubicacion: item.ubicacion || null,
        responsable: auth.user.name || auth.user.username,
        fecha_trabajo: fecha,
        datos_generales: {
          codigo: 'REG-PRE-001',
          obra: '',
          poOc: item.ordenCompra || '',
          area: 'PRESERVACION',
          disciplina: '',
          tipoMantenimiento: '',
          frecuencia: item.frecuencia || '',
          estadoBodega: item.estado || '',
          revision: '1',
          fechaFormato: fecha,
        },
        identificacion: {
          serieTag: item.tag || '',
          itemCode: item.itemCode || '',
          nombreEquipo: item.descripcion || '',
          especificaciones: '',
        },
        usuario_creacion: auth.user.name || auth.user.username,
      })
      .select()
      .single();
    if (insertErr) throw new Error(insertErr.message);

    // Checklist inicial a partir del catálogo de actividades configurables
    const { data: actividadesConfig, error: actCfgErr } = await supabase
      .from('actividades_protocolo_config')
      .select('*')
      .eq('activo', true)
      .order('orden');
    if (actCfgErr) throw new Error(actCfgErr.message);

    if (actividadesConfig?.length) {
      const { error: actInsertErr } = await supabase.from('protocolo_actividades').insert(
        actividadesConfig.map((a) => ({
          protocolo_id: protocolo.id,
          codigo: a.codigo,
          nombre: a.nombre,
          unidad: a.unidad,
          responsable: auth.user.name || auth.user.username,
          orden: a.orden,
        }))
      );
      if (actInsertErr) throw new Error(actInsertErr.message);
    }

    await supabase.from('protocolo_historial').insert({
      protocolo_id: protocolo.id,
      tipo_evento: 'CREACION',
      usuario: auth.user.name || auth.user.username,
      fecha,
      hora,
    });

    return NextResponse.json(protocolo, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}
