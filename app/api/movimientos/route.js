import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { savePhotos } from '@/lib/upload';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile } from '@/lib/helpers';
import { crearConCodigo } from '@/lib/server/nextCode';

// GET exige solo sesión válida: el historial de movimientos alimenta
// vistas de más de un módulo (dashboard, stock, historial).
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const supabase = getSupabaseAdmin();
    const rows = await fetchAllRows(() => supabase.from('movimientos').select('*').order('id', { ascending: true }));
    return NextResponse.json(rows);
  } catch (err) {
    return serverError(err, 'No se pudieron obtener los movimientos.');
  }
}

export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS.despachos);
  if (!auth.ok) return auth.response;
  try {
    const form = await req.json();
    const supabase = getSupabaseAdmin();

    // Revalidación en servidor — nunca confiar en el formulario.
    const cantidad = Number(form?.cantidad);
    if (!cantidad || isNaN(cantidad) || cantidad <= 0) {
      return NextResponse.json({ error: 'La cantidad debe ser un número mayor que cero' }, { status: 400 });
    }
    if (!form?.itemId) {
      return NextResponse.json({ error: 'Debes seleccionar el material del movimiento' }, { status: 400 });
    }
    if (!form?.fecha) {
      return NextResponse.json({ error: 'La fecha del movimiento es obligatoria' }, { status: 400 });
    }
    if (!String(form?.responsable || '').trim()) {
      return NextResponse.json({ error: 'El responsable del movimiento es obligatorio' }, { status: 400 });
    }
    const { data: itemRow, error: itemRowErr } = await supabase
      .from('items')
      .select('id')
      .eq('id', form.itemId)
      .maybeSingle();
    if (itemRowErr) throw new Error(itemRowErr.message);
    if (!itemRow) {
      return NextResponse.json({ error: 'El material seleccionado no existe o fue eliminado' }, { status: 400 });
    }

    // Check validation settings
    const { data: rules, error: rulesErr } = await supabase
      .from('validaciones')
      .select('id, valor, activo');
    if (rulesErr) throw new Error(rulesErr.message);
    const getRule = (ruleId) => rules.find((r) => r.id === ruleId);

    // Business validations for Despachos (Salidas)
    if (form.tipo === 'Salida') {
      const ptRule = getRule('picking_ticket_required');
      if (ptRule && ptRule.activo === 1 && ptRule.valor === 'true' && !form.pickingTicket) {
        return NextResponse.json({ error: "El Picking Ticket es obligatorio según la configuración activa del sistema." }, { status: 400 });
      }

      const fmrRule = getRule('fmr_required');
      if (fmrRule && fmrRule.activo === 1 && fmrRule.valor === 'true' && !form.fmr) {
        return NextResponse.json({ error: "El FMR (Ficha de Movimiento de Repuesto) es obligatorio." }, { status: 400 });
      }

      const allowNegativeRule = getRule('allow_negative_stock');
      if (!allowNegativeRule || allowNegativeRule.activo !== 1 || allowNegativeRule.valor !== 'true') {
        const { data: movs, error: movsErr } = await supabase
          .from('movimientos')
          .select('tipo, cantidad')
          .eq('itemId', form.itemId);
        if (movsErr) throw new Error(movsErr.message);
        let currentStock = 0;
        for (const m of movs) {
          if (m.tipo === 'Entrada') currentStock += m.cantidad;
          else currentStock -= m.cantidad;
        }
        if (currentStock - Number(form.cantidad) < 0) {
          return NextResponse.json({ error: `Stock insuficiente. Disponible: ${currentStock}, solicitado: ${form.cantidad}` }, { status: 400 });
        }
      }
    }

    const { hora } = nowChile();
    const fechaHora = `${form.fecha} ${hora}`;
    // `movimientos` no tiene columna propia para observaciones — el
    // textarea de DespachoFormModal se mandaba en el payload pero nunca
    // se guardaba en ningún lado, se perdía en silencio. Se agrega al
    // detalle (mismo lugar donde ya viajan FMR/Picking/Guía/OC) en vez
    // de agregar una columna nueva para un solo campo de texto libre.
    const detalle = form.tipo === 'Salida'
      ? `Despacho · FMR ${form.fmr || '—'} · Picking ${form.pickingTicket || '—'}${form.observaciones ? ` · ${form.observaciones}` : ''}`
      : `Recepción · Guía ${form.guia || '—'} · OC ${form.ordenCompra || '—'}`;

    // Función de Postgres que rellena huecos (reusa el número libre más
    // bajo) — ver supabase/migrations/2026_numeracion_reutiliza_huecos.sql.
    const { codigo: movId } = await crearConCodigo(supabase, 'siguiente_id_movimiento', (candidato) =>
      supabase.from('movimientos').insert({
        id: candidato,
        itemId: form.itemId,
        fecha: form.fecha,
        hora,
        fechaHora,
        tipo: form.tipo,
        cantidad: form.cantidad,
        usuario: form.responsable,
        detalle,
        guia: form.guia || '',
        ordenCompra: form.ordenCompra || '',
        fmr: form.fmr || '',
        pickingTicket: form.pickingTicket || '',
        fotoCount: form.photos ? form.photos.length : 0,
      })
    );

    if (form.photos && form.photos.length) {
      await savePhotos(form.photos, 'movimiento', movId, form.responsable);
    }

    const { data: insertedMov, error: selectErr } = await supabase
      .from('movimientos')
      .select('*')
      .eq('id', movId)
      .single();

    return NextResponse.json({ success: true, id: movId, movimiento: insertedMov });
  } catch (err) {
    return serverError(err, 'No se pudo registrar el movimiento.');
  }
}
