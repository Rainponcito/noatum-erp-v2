import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { GROUP_COLORS, WAREHOUSE_ZONES, parsePoints } from '@/lib/warehouseZones';

const ZONE_KEY_RE = /^[A-Z0-9_-]{1,30}$/;
const KIND_VALUES = ['material', 'no-material', 'building'];

function validatePoints(points) {
  const parsed = parsePoints(points);
  return parsed.length >= 3 && parsed.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}

// Si `bodega_zonas` (o `rename_zona`) todavía no existen porque la
// migración 2026_mapa_bodega_zonas.sql no se corrió en Supabase, TODA
// escritura acá falla — sin esto, el cliente solo ve "no se pudo
// guardar/borrar el patio" sin ninguna pista real de por qué. Detecta
// ese caso puntual (tabla/función inexistente) y lo dice explícito; para
// cualquier otro error real de Supabase, sigue sin exponer el detalle
// técnico al cliente (mismo criterio que el resto de la API).
function respondError(err, fallback) {
  const code = err?.code;
  const msg = err?.message || '';
  if (code === '42P01' || code === 'PGRST205' || code === '42883' || /schema cache|does not exist/i.test(msg)) {
    return serverError(err, 'Falta correr la migración del Mapa de Bodega en Supabase (2026_mapa_bodega_zonas.sql) — sin eso no se pueden crear, guardar ni borrar patios.', 503);
  }
  return serverError(err, fallback);
}

// GET: cualquier rol con acceso al Mapa de Bodega lee la lista completa
// de patios vigente — reemplaza a WAREHOUSE_ZONES como fuente en vivo
// (ver lib/warehouseZones.js).
export async function GET() {
  const auth = await requireRole(MODULE_ACCESS['mapa-bodega']);
  if (!auth.ok) return auth.response;
  try {
    const { data, error } = await auth.supabase.from('bodega_zonas').select('*').order('zone_key', { ascending: true });
    if (error) throw error;
    return NextResponse.json(data || []);
  } catch (err) {
    return respondError(err, 'No se pudieron obtener los patios del mapa.');
  }
}

// POST: solo Admin — crea un patio nuevo desde cero (clave, nombre,
// grupo/color, tipo y forma inicial, dibujada arrastrando en el mapa
// antes de guardar).
export async function POST(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { zoneKey, label, descripcion, group, kind, points } = await req.json();
    const key = String(zoneKey || '').trim().toUpperCase();
    if (!ZONE_KEY_RE.test(key)) {
      return NextResponse.json({ error: 'La clave del patio debe ser letras, números, "-" o "_" (máx 30 caracteres)' }, { status: 400 });
    }
    if (!String(label || '').trim()) {
      return NextResponse.json({ error: 'Falta el nombre del patio' }, { status: 400 });
    }
    if (!Object.keys(GROUP_COLORS).includes(group)) {
      return NextResponse.json({ error: 'Grupo/color inválido' }, { status: 400 });
    }
    if (!KIND_VALUES.includes(kind)) {
      return NextResponse.json({ error: 'Tipo de zona inválido' }, { status: 400 });
    }
    if (!validatePoints(points)) {
      return NextResponse.json({ error: 'La forma necesita al menos 3 puntos válidos' }, { status: 400 });
    }

    const { data: existing } = await auth.supabase.from('bodega_zonas').select('zone_key').eq('zone_key', key).maybeSingle();
    if (existing) {
      return NextResponse.json({ error: `Ya existe un patio con la clave "${key}"` }, { status: 409 });
    }

    const usuario = auth.user.name || auth.user.username;
    const { data, error } = await auth.supabase
      .from('bodega_zonas')
      .insert({
        zone_key: key,
        label: String(label).trim(),
        descripcion: descripcion ? String(descripcion).trim() : null,
        group_key: group,
        kind,
        puntos: points,
        creado_por: usuario,
        editado_por: usuario,
      })
      .select('*')
      .single();
    if (error) throw error;

    return NextResponse.json(data);
  } catch (err) {
    return respondError(err, 'No se pudo crear el patio.');
  }
}

// PUT: solo Admin — edita un patio existente. Body:
//   { zoneKey }                                    — clave actual (obligatorio)
//   { newKey }                                      — si viene y difiere de zoneKey, renombra
//                                                      (cascada a materiales/catálogo/trazados GPS vía rename_zona)
//   { label, descripcion, group, kind, points }      — cualquiera, parcial
//   { resetToDefault: true }                         — vuelve a la forma/nombre original de WAREHOUSE_ZONES
//                                                      (solo si la clave actual coincide con un patio original)
export async function PUT(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const zoneKey = String(body.zoneKey || '').trim().toUpperCase();
    if (!zoneKey) return NextResponse.json({ error: 'Falta la clave del patio a editar' }, { status: 400 });

    const usuario = auth.user.name || auth.user.username;

    if (body.resetToDefault) {
      const original = WAREHOUSE_ZONES.find((z) => z.key === zoneKey && z.points);
      if (!original) {
        return NextResponse.json({ error: 'Este patio no tiene una forma original para restablecer (fue creado desde la app o renombrado)' }, { status: 400 });
      }
      const { data, error } = await auth.supabase
        .from('bodega_zonas')
        .update({
          label: original.label,
          descripcion: original.descripcion || null,
          group_key: original.group,
          kind: original.kind,
          puntos: original.points,
          editado_por: usuario,
          updated_at: new Date().toISOString(),
        })
        .eq('zone_key', zoneKey)
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json(data);
    }

    let effectiveKey = zoneKey;
    const newKey = body.newKey ? String(body.newKey).trim().toUpperCase() : null;
    if (newKey && newKey !== zoneKey) {
      if (!ZONE_KEY_RE.test(newKey)) {
        return NextResponse.json({ error: 'La clave nueva debe ser letras, números, "-" o "_" (máx 30 caracteres)' }, { status: 400 });
      }
      const { data: taken } = await auth.supabase.from('bodega_zonas').select('zone_key').eq('zone_key', newKey).maybeSingle();
      if (taken) {
        return NextResponse.json({ error: `Ya existe un patio con la clave "${newKey}"` }, { status: 409 });
      }
      const { error: rpcErr } = await auth.supabase.rpc('rename_zona', { p_old_key: zoneKey, p_new_key: newKey });
      if (rpcErr) throw rpcErr;
      effectiveKey = newKey;
    }

    const patch = { editado_por: usuario, updated_at: new Date().toISOString() };
    if (body.label != null) {
      if (!String(body.label).trim()) return NextResponse.json({ error: 'El nombre no puede quedar vacío' }, { status: 400 });
      patch.label = String(body.label).trim();
    }
    if (body.descripcion != null) patch.descripcion = String(body.descripcion).trim() || null;
    if (body.group != null) {
      if (!Object.keys(GROUP_COLORS).includes(body.group)) return NextResponse.json({ error: 'Grupo/color inválido' }, { status: 400 });
      patch.group_key = body.group;
    }
    if (body.kind != null) {
      if (!KIND_VALUES.includes(body.kind)) return NextResponse.json({ error: 'Tipo de zona inválido' }, { status: 400 });
      patch.kind = body.kind;
    }
    if (body.points != null) {
      if (!validatePoints(body.points)) return NextResponse.json({ error: 'La forma necesita al menos 3 puntos válidos' }, { status: 400 });
      patch.puntos = body.points;
    }

    const { data, error } = await auth.supabase.from('bodega_zonas').update(patch).eq('zone_key', effectiveKey).select('*').single();
    if (error) throw error;

    return NextResponse.json(data);
  } catch (err) {
    return respondError(err, 'No se pudo guardar el patio.');
  }
}

// DELETE: solo Admin — borra cualquier patio, incluidos los originales.
// Bloqueado (409) si todavía hay materiales ubicados ahí: borrar el
// patio sin mover antes esos materiales los dejaría con una ubicación
// que ya no existe en ningún lado.
export async function DELETE(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const zoneKey = String(searchParams.get('zoneKey') || '').trim().toUpperCase();
    if (!zoneKey) return NextResponse.json({ error: 'Falta el patio a borrar' }, { status: 400 });

    const { count, error: countErr } = await auth.supabase
      .from('items')
      .select('id', { count: 'exact', head: true })
      .or(`ubicacion.eq.${zoneKey},ubicacion.like.${zoneKey}-%`);
    if (countErr) throw countErr;
    if (count > 0) {
      return NextResponse.json(
        { error: `No se puede borrar: todavía hay ${count} material(es) ubicado(s) en "${zoneKey}" — muévelos a otro patio primero.` },
        { status: 409 }
      );
    }

    await auth.supabase.from('bodega_zona_poligonos').delete().eq('zone_key', zoneKey);
    await auth.supabase.from('catalogos').delete().eq('categoria', 'ubicaciones').eq('valor', zoneKey);
    const { error } = await auth.supabase.from('bodega_zonas').delete().eq('zone_key', zoneKey);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return respondError(err, 'No se pudo borrar el patio.');
  }
}
