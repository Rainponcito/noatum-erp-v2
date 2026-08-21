import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { savePhotos } from '@/lib/upload';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile } from '@/lib/helpers';

// sin restricción de rol, mismo criterio que GET /api/items
export async function GET(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const supabase = auth.supabase;
    const { searchParams } = new URL(req.url);
    const query = (searchParams.get('query') || '').trim().toUpperCase();

    const buildQuery = () => {
      let builder = supabase.from('recepciones').select('*').order('created_at', { ascending: false }).order('id', { ascending: true });
      if (query) {
        builder = builder.or(`codigo.ilike.%${query}%,guia.ilike.%${query}%,proveedor.ilike.%${query}%`);
      }
      return builder;
    };

    const data = await fetchAllRows(buildQuery);
    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudieron obtener las recepciones.');
  }
}

// todo pasa por un RPC atómico (public.crear_recepcion, ver
// supabase/migrations/2026_recepciones_crear_recepcion_consolidado.sql) — si
// falla una línea, Postgres revierte todo, nunca queda una recepción a medias
export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS.recepciones);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const requestId = req.headers.get('Idempotency-Key') || req.headers.get('X-Client-Request-Id');
    let payloadBase = requestId && !body.client_request_id && !body.clientRequestId
      ? { ...body, client_request_id: requestId }
      : body;
    // solo Soporte puede elegir la fecha (carga de historial real), el resto
    // siempre queda con hoy sin importar qué mande el payload
    if (auth.user.role !== ROLES.SOPORTE) {
      payloadBase = { ...payloadBase, fecha: nowChile().fecha };
    }
    const controlInventarioIndexes = [];
    // rango start/count de cada línea en el data.items plano que devuelve la RPC,
    // para saber a qué movimientos adjuntar las fotos después
    const lineaRanges = [];
    let outputIndex = 0;
    const payload = Array.isArray(payloadBase.lineas)
      ? {
          ...payloadBase,
          lineas: payloadBase.lineas.map((linea) => {
            const count = linea?.tipoControl === 'individual'
              ? Math.max(1, Array.isArray(linea.unidades) ? linea.unidades.length : Number(linea.cantidad || 1))
              : 1;
            const isControlInventario = linea?.requierePreservacion === 'CONTROL_INVENTARIO';
            // 'PENDIENTE' es "decidir después" — para la RPC, no mandar true/false
            const isPendiente = linea?.requierePreservacion === 'PENDIENTE';
            if (isControlInventario) {
              for (let i = 0; i < count; i += 1) controlInventarioIndexes.push(outputIndex + i);
            }
            lineaRanges.push({ start: outputIndex, count, fotos: Array.isArray(linea?.fotos) ? linea.fotos : [] });
            outputIndex += count;
            return (isControlInventario || isPendiente) ? { ...linea, requierePreservacion: null } : linea;
          }),
        }
      : payloadBase;

    const usuario = auth.user.name || auth.user.username;
    const { data, error } = await auth.supabase.rpc('crear_recepcion', { p_payload: payload, p_usuario: usuario });

    if (error) {
      const msg = error.message || '';
      if (msg.includes('VALIDATION_FAILED')) {
        return NextResponse.json({ error: msg.replace(/^.*VALIDATION_FAILED:\s*/, '') }, { status: 400 });
      }
      // ojo: cantidad es integer en la base, una planilla con "7449,30" rompe acá
      if (msg.includes('invalid input syntax for type integer')) {
        return NextResponse.json({ error: 'Una de las líneas tiene una cantidad con decimales — este sistema solo acepta cantidades enteras.' }, { status: 400 });
      }
      throw new Error(msg);
    }

    if (controlInventarioIndexes.length && Array.isArray(data?.items)) {
      const targetIds = controlInventarioIndexes
        .map((idx) => data.items[idx]?.item?.id)
        .filter(Boolean);
      if (targetIds.length) {
        const { error: updateErr } = await auth.supabase
          .from('items')
          .update({ clasificacionPreservacion: 'CONTROL_INVENTARIO' })
          .in('id', targetIds);
        if (updateErr) throw new Error(updateErr.message);

        const { fecha, hora } = nowChile();
        const { error: histErr } = await auth.supabase.from('clasificacion_preservacion_historial').insert(targetIds.map((itemId) => ({
          item_id: itemId,
          estado_anterior: 'PENDIENTE',
          estado_nuevo: 'CONTROL_INVENTARIO',
          usuario,
          fecha,
          hora,
          observacion: 'Clasificado desde recepción como Control de inventario',
        })));
        if (histErr) throw new Error(histErr.message);
        data.items = data.items.map((entry) => targetIds.includes(entry?.item?.id)
          ? { ...entry, item: { ...entry.item, clasificacionPreservacion: 'CONTROL_INVENTARIO' } }
          : entry);
      }
    }

    // se sube recién acá porque hasta que la RPC no crea los movimientos no hay
    // recordId. si la línea es individual con varias unidades, la misma foto
    // queda en todos los movimientos de esa línea (es evidencia del lote)
    if (Array.isArray(data?.items) && lineaRanges.some((r) => r.fotos.length)) {
      for (const range of lineaRanges) {
        if (!range.fotos.length) continue;
        for (let i = range.start; i < range.start + range.count; i += 1) {
          const movId = data.items[i]?.movimientoId;
          if (!movId) continue;
          await savePhotos(range.fotos, 'movimiento', movId, usuario);
          // la RPC inserta el movimiento con fotoCount 0, se corrige acá
          await auth.supabase.from('movimientos').update({ fotoCount: range.fotos.length }).eq('id', movId);
        }
      }
    }

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo registrar la recepción.');
  }
}
