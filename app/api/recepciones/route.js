import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { savePhotos } from '@/lib/upload';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile } from '@/lib/helpers';

// GET exige solo sesión válida, mismo criterio que GET /api/items: la
// lista de recepciones alimenta búsquedas/trazabilidad que pueden
// necesitar otros módulos, no solo Recepción.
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

// Crea una recepción completa (cabecera + N líneas + M ítems + M
// movimientos) mediante una única función RPC atómica en PostgreSQL
// (public.crear_recepcion — ver
// supabase/migrations/2026_recepciones_crear_recepcion_consolidado.sql,
// la versión vigente). Si cualquier línea falla su validación, Postgres
// revierte todo lo insertado hasta ese punto — nunca queda una recepción
// a medias.
export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS.recepciones);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const requestId = req.headers.get('Idempotency-Key') || req.headers.get('X-Client-Request-Id');
    let payloadBase = requestId && !body.client_request_id && !body.clientRequestId
      ? { ...body, client_request_id: requestId }
      : body;
    // El campo "Fecha de recepción" solo se muestra en el formulario para
    // Soporte (ver NuevaRecepcionModal.jsx — pensado para cargar historial
    // real, ej. materiales de Leach Pad, sin quedar todos con la fecha de
    // hoy). El resto de los roles nunca ve ese campo, pero el navegador no
    // es de fiar para hacer cumplir un permiso — se revalida acá: cualquier
    // `fecha` que no venga de Soporte se pisa con la fecha real de hoy,
    // pase lo que pase en el payload recibido.
    if (auth.user.role !== ROLES.SOPORTE) {
      payloadBase = { ...payloadBase, fecha: nowChile().fecha };
    }
    const controlInventarioIndexes = [];
    // Rango (start/count) de cada línea dentro del arreglo plano
    // `data.items` que devuelve la RPC — una línea "individual" con N
    // unidades ocupa N posiciones consecutivas. Se usa para saber a qué
    // movimiento(s) adjuntar la evidencia fotográfica de cada línea una
    // vez creada (ver más abajo, después de llamar a la RPC).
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
            // 'PENDIENTE' es la opción explícita "decidir después" del
            // formulario (ver NuevaRecepcionModal.jsx) — para la función SQL
            // crear_recepcion, no clasificar todavía es simplemente no mandar
            // true/false (queda "clasificacionPreservacion = PENDIENTE" por
            // default, ver el migration). Pensado para cargar historial real
            // por lote sin forzar una clasificación material por material.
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

    // El responsable/auditor de la operación viene de la sesión verificada,
    // no del payload enviado por el navegador.
    const usuario = auth.user.name || auth.user.username;
    const { data, error } = await auth.supabase.rpc('crear_recepcion', { p_payload: payload, p_usuario: usuario });

    if (error) {
      const msg = error.message || '';
      if (msg.includes('VALIDATION_FAILED')) {
        return NextResponse.json({ error: msg.replace(/^.*VALIDATION_FAILED:\s*/, '') }, { status: 400 });
      }
      // "cantidad" es integer en la base — una cantidad con decimales
      // (ej. una planilla con "7449,30") rompe acá con un error de
      // Postgres, no un VALIDATION_FAILED, y antes cualquiera de los dos
      // caía en el mensaje genérico de más abajo sin decir cuál era el
      // problema real.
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

    // Evidencia fotográfica por línea: se sube recién acá porque hasta que
    // la RPC no crea los materiales/movimientos no existe un recordId al
    // cual asociarlas. Mismo criterio que la recepción simple (tipo
    // 'movimiento', ver app/api/items/route.js) — si la línea es
    // "individual" con varias unidades, la misma evidencia queda asociada
    // a cada movimiento generado por esa línea (es evidencia del lote
    // recibido, no de una unidad puntual).
    if (Array.isArray(data?.items) && lineaRanges.some((r) => r.fotos.length)) {
      for (const range of lineaRanges) {
        if (!range.fotos.length) continue;
        for (let i = range.start; i < range.start + range.count; i += 1) {
          const movId = data.items[i]?.movimientoId;
          if (!movId) continue;
          await savePhotos(range.fotos, 'movimiento', movId, usuario);
          // La RPC siempre inserta el movimiento con fotoCount 0 (las fotos
          // recién existen acá) — se corrige ahora que se sabe cuántas se
          // subieron, mismo criterio que la recepción simple.
          await auth.supabase.from('movimientos').update({ fotoCount: range.fotos.length }).eq('id', movId);
        }
      }
    }

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo registrar la recepción.');
  }
}
