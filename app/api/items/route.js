import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { savePhotos } from '@/lib/upload';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile, diasDeFrecuencia } from '@/lib/helpers';
import { crearConCodigo } from '@/lib/server/nextCode';

// sin restricción de rol a propósito: preservacion necesita la lista de materiales
// aunque no tenga acceso al módulo Materiales
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const supabase = getSupabaseAdmin();
    const items = await fetchAllRows(() => supabase.from('items').select('*').order('id', { ascending: true }));

    const upperItems = items.map((it) => ({
      ...it,
      descripcion: it.descripcion ? String(it.descripcion).toUpperCase() : '',
      proveedor: it.proveedor ? String(it.proveedor).toUpperCase() : '',
      tag: it.tag ? String(it.tag).toUpperCase() : '',
      itemCode: it.itemCode ? String(it.itemCode).toUpperCase() : '',
      unidad: it.unidad ? String(it.unidad).toUpperCase() : '',
      ubicacion: it.ubicacion ? String(it.ubicacion).toUpperCase() : '',
      custodia: it.custodia ? String(it.custodia).toUpperCase() : '',
      observaciones: it.observaciones ? String(it.observaciones).toUpperCase() : '',
    }));

    return NextResponse.json(upperItems);
  } catch (err) {
    return serverError(err, 'No se pudieron obtener los materiales.');
  }
}

export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS.recepciones);
  if (!auth.ok) return auth.response;
  try {
    const data = await req.json();
    const { mode, existingId, form, photos, fecha, requierePreservacion } = data;
    const supabase = getSupabaseAdmin();

    // revalida en servidor, nunca confiar en el form del cliente
    const cantidad = Number(form?.cantidad);
    if (!cantidad || isNaN(cantidad) || cantidad <= 0) {
      return NextResponse.json({ error: 'La cantidad debe ser un número mayor que cero' }, { status: 400 });
    }
    if (!fecha) {
      return NextResponse.json({ error: 'La fecha de la recepción es obligatoria' }, { status: 400 });
    }
    if (mode !== 'existing' && !String(form?.descripcion || '').trim()) {
      return NextResponse.json({ error: 'La descripción del material es obligatoria' }, { status: 400 });
    }
    if (!String(form?.responsable || '').trim()) {
      return NextResponse.json({ error: 'El responsable de la recepción es obligatorio' }, { status: 400 });
    }
    if (mode !== 'existing') {
      if (!String(form?.proveedor || '').trim()) {
        return NextResponse.json({ error: 'El proveedor es obligatorio' }, { status: 400 });
      }
      if (!String(form?.unidad || '').trim()) {
        return NextResponse.json({ error: 'La unidad de medida es obligatoria' }, { status: 400 });
      }
      if (!String(form?.ubicacion || '').trim()) {
        return NextResponse.json({ error: 'La ubicación es obligatoria' }, { status: 400 });
      }
      if (!String(form?.custodia || '').trim()) {
        return NextResponse.json({ error: 'La custodia es obligatoria' }, { status: 400 });
      }
    }

    const { hora } = nowChile();
    const fechaHora = `${fecha} ${hora}`;

    // ojo: Item Code y TAG no son únicos acá, dos materiales físicos distintos
    // pueden compartir uno. nunca se busca/reutiliza un item por itemCode/tag,
    // el mode 'new'/'existing' que elige el usuario en el form manda
    let itemId;

    if (mode === 'existing') {
      if (!existingId) {
        return NextResponse.json({ error: 'Debes seleccionar el material existente (Código Noatum) que estás recibiendo' }, { status: 400 });
      }
      const { data: existsRow, error: existsErr } = await supabase
        .from('items')
        .select('id')
        .eq('id', existingId)
        .maybeSingle();
      if (existsErr) throw new Error(existsErr.message);
      if (!existsRow) {
        return NextResponse.json({ error: 'El material seleccionado no existe o fue eliminado' }, { status: 400 });
      }
      itemId = existingId;
    } else {
      // material nuevo siempre crea un registro independiente, aunque itemCode/tag coincida con otro
      // mismo RPC que la recepción múltiple, rellena huecos en vez de incremental (ver
      // supabase/migrations/2026_numeracion_reutiliza_huecos.sql). id es UUID, lo genera Postgres
      const toUpper = (str) => (str ? String(str).toUpperCase().trim() : '');

      // requierePreservacion puede venir null (integraciones viejas), ahí queda el default 'PENDIENTE'
      const clasificacionInicial = requierePreservacion === true ? 'REQUIERE'
        : requierePreservacion === false ? 'NO_REQUIERE'
        : requierePreservacion === 'CONTROL_INVENTARIO' ? 'CONTROL_INVENTARIO'
        : undefined;

      const { data: newItem } = await crearConCodigo(supabase, 'siguiente_codigo_noatum', (codigoNoatum) =>
        supabase
          .from('items')
          .insert({
            codigoNoatum,
            descripcion: toUpper(form.descripcion),
            proveedor: toUpper(form.proveedor),
            tag: toUpper(form.tag),
            itemCode: toUpper(form.itemCode),
            unidad: toUpper(form.unidad),
            ubicacion: toUpper(form.ubicacion),
            custodia: toUpper(form.custodia),
            estado: 'Activo',
            tipoResguardo: form.tipoResguardo || null,
            frecuencia: form.tipoResguardo ? form.frecuencia : '',
            guia: toUpper(form.guia),
            ordenCompra: toUpper(form.ordenCompra),
            observaciones: toUpper(form.observaciones),
            fotoCount: photos ? photos.length : 0,
            ...(clasificacionInicial ? { clasificacionPreservacion: clasificacionInicial } : {}),
          })
          .select()
          .single()
      );
      itemId = newItem.id;

      // misma tabla/formato que /api/items/[id]/clasificacion
      if (clasificacionInicial) {
        const { error: histErr } = await supabase.from('clasificacion_preservacion_historial').insert({
          item_id: itemId,
          estado_anterior: 'PENDIENTE',
          estado_nuevo: clasificacionInicial,
          usuario: form.responsable || 'sistema',
          fecha,
          hora,
          observacion: 'Clasificado durante el registro de la recepción',
        });
        if (histErr) throw new Error(histErr.message);
      }

      if (form.tipoResguardo) {
        // form.frecuencia es un nombre ('MENSUAL'...), no un número
        const freqDays = diasDeFrecuencia(form.frecuencia);
        let proxima_fecha = null;
        if (freqDays > 0) {
          const d = new Date(fecha + 'T12:00:00');
          d.setDate(d.getDate() + freqDays);
          proxima_fecha = d.toISOString().slice(0, 10);
        }
        const { error: progErr } = await supabase.from('programas_preservacion').insert({
          item_id: itemId,
          frecuencia_dias: freqDays,
          tipo_resguardo: form.tipoResguardo,
          protocolos: '',
          ultima_fecha: null,
          proxima_fecha,
          estado: 'En Plazo',
          activo: 1,
        });
        if (progErr) throw new Error(progErr.message);
      }
    }

    const { data: itemRows, error: itemErr } = await supabase
      .from('items')
      .select('proveedor')
      .eq('id', itemId);
    if (itemErr) throw new Error(itemErr.message);
    const proveedor = itemRows[0]?.proveedor || '';
    const detalle = `Recepción · Guía ${form.guia || '—'} · ${form.proveedor || proveedor}`;

    const { codigo: movId } = await crearConCodigo(supabase, 'siguiente_id_movimiento', (movIdCandidato) =>
      supabase.from('movimientos').insert({
        id: movIdCandidato,
        itemId,
        fecha,
        hora,
        fechaHora,
        tipo: 'Entrada',
        cantidad: form.cantidad,
        usuario: form.responsable,
        detalle,
        guia: form.guia,
        ordenCompra: form.ordenCompra,
        fmr: '',
        pickingTicket: '',
        fotoCount: photos ? photos.length : 0,
      })
    );

    if (photos && photos.length) {
      await savePhotos(photos, 'movimiento', movId, form.responsable);
    }

    const { data: itemResult, error: itemResultErr } = await supabase
      .from('items')
      .select('*')
      .eq('id', itemId);
    if (itemResultErr) throw new Error(itemResultErr.message);

    const upperItem = itemResult[0] ? {
      ...itemResult[0],
      descripcion: itemResult[0].descripcion ? String(itemResult[0].descripcion).toUpperCase() : '',
      proveedor: itemResult[0].proveedor ? String(itemResult[0].proveedor).toUpperCase() : '',
      tag: itemResult[0].tag ? String(itemResult[0].tag).toUpperCase() : '',
      itemCode: itemResult[0].itemCode ? String(itemResult[0].itemCode).toUpperCase() : '',
      unidad: itemResult[0].unidad ? String(itemResult[0].unidad).toUpperCase() : '',
      ubicacion: itemResult[0].ubicacion ? String(itemResult[0].ubicacion).toUpperCase() : '',
      custodia: itemResult[0].custodia ? String(itemResult[0].custodia).toUpperCase() : '',
      observaciones: itemResult[0].observaciones ? String(itemResult[0].observaciones).toUpperCase() : '',
    } : null;

    const { data: insertedMov, error: selectMovErr } = await supabase
      .from('movimientos')
      .select('*')
      .eq('id', movId)
      .single();

    return NextResponse.json({ success: true, itemId, item: upperItem, movimiento: insertedMov });
  } catch (err) {
    return serverError(err, 'No se pudo registrar la recepción.');
  }
}

// solo admin — el individual en items/[id] permite operador también
export async function DELETE(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const supabase = auth.supabase;
    const { ids } = await req.json();
    if (!ids || !Array.isArray(ids)) {
      return NextResponse.json({ error: 'Falta la lista de IDs a eliminar' }, { status: 400 });
    }

    const deleted = [];
    const omitted = [];
    const errors = [];

    for (const id of ids) {
      const { data: item, error: itemErr } = await supabase
        .from('items')
        .select('codigoNoatum')
        .eq('id', id)
        .maybeSingle();

      if (itemErr || !item) {
        errors.push({ id, reason: 'Material no encontrado o error en BD' });
        continue;
      }

      const code = item.codigoNoatum || 'DESCONOCIDO';

      // único bloqueo real es protocolos_preservacion (RESTRICT). movimientos y
      // preservaciones se limpian solos en cascada, no son motivo para omitir
      const { count: protoCount, error: protoErr } = await supabase
        .from('protocolos_preservacion')
        .select('*', { count: 'exact', head: true })
        .eq('item_id', id);

      if (protoErr) {
        errors.push({ id, code, reason: 'Error al consultar historial en la BD' });
        continue;
      }

      if ((protoCount || 0) > 0) {
        omitted.push({
          id,
          code,
          reason: `${protoCount} protocolo(s) de preservación asociado(s)`
        });
        continue;
      }

      // mismo orden que items/[id]/route.js
      const { error: movDelErr } = await supabase.from('movimientos').delete().eq('itemId', id);
      const { error: ejeDelErr } = await supabase.from('ejecuciones').delete().eq('itemId', id);
      if (movDelErr || ejeDelErr) {
        console.error(`Error al limpiar historial del material ${id}:`, movDelErr || ejeDelErr);
        errors.push({ id, code, reason: 'No se pudo eliminar por un error interno' });
        continue;
      }

      await supabase.from('fotos').delete().eq('tipo', 'item').eq('recordId', id);

      const { error: delErr } = await supabase
        .from('items')
        .delete()
        .eq('id', id);

      if (delErr) {
        console.error(`Error al eliminar material ${id}:`, delErr);
        errors.push({ id, code, reason: 'No se pudo eliminar por un error interno' });
      } else {
        deleted.push({ id, code });
      }
    }

    return NextResponse.json({
      success: true,
      deleted,
      omitted,
      errors
    });
  } catch (err) {
    return serverError(err, 'No se pudo completar la eliminación masiva.');
  }
}
