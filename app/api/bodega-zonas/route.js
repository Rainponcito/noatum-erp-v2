import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { GROUP_COLORS, WAREHOUSE_ZONES, parsePoints } from '@/lib/warehouseZones';

const ZONE_KEY_RE = /^[A-Z0-9_-]{1,30}$/;
const KIND_VALUES = ['material', 'no-material', 'building', 'contenedor'];
const MAX_RACKS = 60;

function validatePoints(points) {
  const parsed = parsePoints(points);
  return parsed.length >= 3 && parsed.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}

// valida racks/parentZoneKey según el kind: en 'contenedor' ambos son
// obligatorios (y el padre se valida contra la lista de zonas ya existentes,
// para que sea real y no sea a su vez otro contenedor — un solo nivel de
// anidado); en 'material' racks es opcional (celdas manuales en vez de la
// grilla automática) y parentZoneKey no aplica; en cualquier otro kind,
// ninguno de los dos aplica. Devuelve { error } o { racks, parentZoneKey }.
async function resolveCeldas(supabase, { kind, racks, parentZoneKey }, { excludeZoneKey } = {}) {
  if (kind === 'material') {
    if (parentZoneKey) return { error: 'Un patio de material no puede tener un patio padre (eso es solo para contenedores)' };
    if (racks == null || racks === '') return { racks: null, parentZoneKey: null };
    const racksNum = Number(racks);
    if (!Number.isInteger(racksNum) || racksNum < 1 || racksNum > MAX_RACKS) {
      return { error: `La cantidad de celdas debe ser un número entero entre 1 y ${MAX_RACKS}` };
    }
    return { racks: racksNum, parentZoneKey: null };
  }

  if (kind !== 'contenedor') return { racks: null, parentZoneKey: null };

  const racksNum = Number(racks);
  if (!Number.isInteger(racksNum) || racksNum < 1 || racksNum > MAX_RACKS) {
    return { error: `La cantidad de racks debe ser un número entero entre 1 y ${MAX_RACKS}` };
  }

  const parentKey = String(parentZoneKey || '').trim().toUpperCase();
  if (!parentKey) return { error: 'Un contenedor necesita el patio al que pertenece' };
  if (parentKey === excludeZoneKey) return { error: 'Un contenedor no puede ser su propio padre' };

  const { data: parent, error } = await supabase.from('bodega_zonas').select('zone_key, kind').eq('zone_key', parentKey).maybeSingle();
  if (error) throw error;
  if (!parent) return { error: `El patio padre "${parentKey}" no existe` };
  if (parent.kind === 'contenedor') return { error: 'El padre de un contenedor tiene que ser un patio, no otro contenedor (un solo nivel de anidado)' };

  return { racks: racksNum, parentZoneKey: parentKey };
}

// si falta correr la migración 2026_mapa_bodega_zonas.sql, toda escritura
// falla con un error genérico de Supabase — esto detecta ese caso puntual
// y lo dice explícito en vez de un "no se pudo guardar" sin pista
function respondError(err, fallback) {
  const code = err?.code;
  const msg = err?.message || '';
  if (code === '42P01' || code === 'PGRST205' || code === '42883' || /schema cache|does not exist/i.test(msg)) {
    return serverError(err, 'Falta correr la migración del Mapa de Bodega en Supabase (2026_mapa_bodega_zonas.sql) — sin eso no se pueden crear, guardar ni borrar patios.', 503);
  }
  return serverError(err, fallback);
}

// reemplaza a WAREHOUSE_ZONES como fuente en vivo (lib/warehouseZones.js)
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

export async function POST(req) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { zoneKey, label, descripcion, group, kind, points, racks, parentZoneKey } = await req.json();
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

    const celdas = await resolveCeldas(auth.supabase, { kind, racks, parentZoneKey }, { excludeZoneKey: key });
    if (celdas.error) {
      return NextResponse.json({ error: celdas.error }, { status: 400 });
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
        racks: celdas.racks,
        parent_zone_key: celdas.parentZoneKey,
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

// edita un patio. body: zoneKey (obligatorio), newKey (renombra, cascada vía
// rename_zona), label/descripcion/group/kind/points (parcial), resetToDefault
// (vuelve a la forma original de WAREHOUSE_ZONES, solo si coincide con un patio original)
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
    // racks/parentZoneKey solo se tocan si vinieron en el body (mover un patio
    // arrastrando su forma, por ejemplo, no manda ninguno de los dos). ojo:
    // "racks: null" explícito (volver a la grilla automática) sí cuenta como
    // "vino en el body" — por eso 'in' y no != null
    const racksTouched = 'racks' in body || 'parentZoneKey' in body;
    if (body.kind === 'contenedor' || racksTouched) {
      // sin kind nuevo en este PUT, hay que saber el kind actual (un patio de
      // material editando solo sus celdas no manda kind) para no exigirle
      // parentZoneKey de contenedor por error
      let effectiveKind = body.kind;
      if (!effectiveKind) {
        const { data: current, error: curErr } = await auth.supabase.from('bodega_zonas').select('kind').eq('zone_key', effectiveKey).maybeSingle();
        if (curErr) throw curErr;
        effectiveKind = current?.kind;
      }
      const resolved = await resolveCeldas(
        auth.supabase,
        { kind: effectiveKind, racks: body.racks, parentZoneKey: body.parentZoneKey },
        { excludeZoneKey: effectiveKey }
      );
      if (resolved.error) return NextResponse.json({ error: resolved.error }, { status: 400 });
      patch.racks = resolved.racks;
      patch.parent_zone_key = resolved.parentZoneKey;
    } else if (body.kind != null && body.kind !== 'contenedor') {
      // pasar de contenedor a otro tipo limpia racks/padre, si no la constraint de la DB lo rechaza
      patch.racks = null;
      patch.parent_zone_key = null;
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

// bloqueado (409) si todavía hay materiales ubicados ahí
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
