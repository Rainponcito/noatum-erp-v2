import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { nowChile } from '@/lib/helpers';
import { crearConCodigo } from '@/lib/server/nextCode';

// Creación masiva de Despachos desde la importación de Excel
// (ImportarDespachosModal.jsx): igual que el borrado masivo de
// materiales, se recorre cada fila server-side (nunca un INSERT masivo)
// para poder validar cada una por separado y devolver un resultado por
// fila. El stock disponible se descuenta en memoria a medida que se
// procesan las filas para que dos filas del mismo material en el mismo
// archivo no puedan sobregirarlo entre sí (cada una ve el saldo ya
// descontado por la anterior, no el de antes de empezar el lote).
export async function POST(req) {
  const auth = await requireRole(MODULE_ACCESS.despachos);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const rows = Array.isArray(body?.rows) ? body.rows : [];
    if (!rows.length) {
      return NextResponse.json({ error: 'No hay filas para importar' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    const { data: rules, error: rulesErr } = await supabase.from('validaciones').select('id, valor, activo');
    if (rulesErr) throw new Error(rulesErr.message);
    const getRule = (id) => rules.find((r) => r.id === id);
    const isActive = (id) => { const r = getRule(id); return !!(r && r.activo === 1 && r.valor === 'true'); };
    const fmrRequired = isActive('fmr_required');
    const ptRequired = isActive('picking_ticket_required');
    const allowNegative = isActive('allow_negative_stock');

    const { data: itemsRows, error: itemsErr } = await supabase.from('items').select('id, codigoNoatum');
    if (itemsErr) throw new Error(itemsErr.message);

    const { data: movRows, error: movErr } = await supabase.from('movimientos').select('itemId, tipo, cantidad');
    if (movErr) throw new Error(movErr.message);
    const stockByItem = {};
    for (const m of movRows) {
      stockByItem[m.itemId] = (stockByItem[m.itemId] || 0) + (m.tipo === 'Entrada' ? m.cantidad : -m.cantidad);
    }

    const { fecha, hora } = nowChile();
    const fechaHora = `${fecha} ${hora}`;

    const created = [];
    const omitted = [];
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {};
      const rowNum = i + 2; // fila 1 del Excel es el encabezado
      const codigo = String(row.codigo || '').trim();
      const cantidad = Number(row.cantidad);
      const responsable = String(row.responsable || '').trim();
      const fmr = String(row.fmr || '').trim();
      const pickingTicket = String(row.pickingTicket || '').trim();
      const observaciones = String(row.observaciones || '').trim();

      const item = itemsRows.find((it) => String(it.codigoNoatum || '').trim().toUpperCase() === codigo.toUpperCase());
      if (!codigo) { errors.push({ row: rowNum, codigo, reason: 'Falta el Código Noatum' }); continue; }
      if (!item) { errors.push({ row: rowNum, codigo, reason: 'Código Noatum no encontrado' }); continue; }
      if (!cantidad || isNaN(cantidad) || cantidad <= 0) { errors.push({ row: rowNum, codigo, reason: 'Cantidad inválida' }); continue; }
      if (!responsable) { errors.push({ row: rowNum, codigo, reason: 'Falta el responsable' }); continue; }
      if (fmrRequired && !fmr) { errors.push({ row: rowNum, codigo, reason: 'El FMR es obligatorio según la configuración activa' }); continue; }
      if (ptRequired && !pickingTicket) { errors.push({ row: rowNum, codigo, reason: 'El Picking Ticket es obligatorio según la configuración activa' }); continue; }

      const disponible = stockByItem[item.id] || 0;
      if (!allowNegative && disponible - cantidad < 0) {
        omitted.push({ row: rowNum, codigo, reason: `Stock insuficiente (disponible: ${disponible})` });
        continue;
      }

      const detalle = `Despacho · FMR ${fmr || '—'} · Picking ${pickingTicket || '—'}${observaciones ? ` · ${observaciones}` : ''} · Importado desde Excel`;

      const { codigo: movId } = await crearConCodigo(supabase, 'siguiente_id_movimiento', (candidato) =>
        supabase.from('movimientos').insert({
          id: candidato,
          itemId: item.id,
          fecha,
          hora,
          fechaHora,
          tipo: 'Salida',
          cantidad,
          usuario: responsable,
          detalle,
          guia: '',
          ordenCompra: '',
          fmr,
          pickingTicket,
          fotoCount: 0,
        })
      );

      stockByItem[item.id] = disponible - cantidad;
      created.push({ row: rowNum, codigo, id: movId });
    }

    return NextResponse.json({ created, omitted, errors });
  } catch (err) {
    return serverError(err, 'No se pudo importar el despacho masivo.');
  }
}
