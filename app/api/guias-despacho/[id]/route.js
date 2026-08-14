import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS, ROLES, hasAdminAccess } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { deleteFromR2, getSignedReadUrl } from '@/lib/storage/r2';

// GET: detalle de una guía + su checklist de chequeo + URL firmada para
// ver el archivo original (PDF/foto) — mismo criterio que /api/photos
// (el objeto en R2 es privado, nunca una URL pública fija).
export async function GET(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { data: guia, error } = await auth.supabase
      .from('guias_despacho')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!guia) return NextResponse.json({ error: 'Guía no encontrada' }, { status: 404 });

    const { data: items, error: itemsErr } = await auth.supabase
      .from('guia_chequeo_items')
      .select('*')
      .eq('guia_id', id)
      .order('orden', { ascending: true });
    if (itemsErr) throw new Error(itemsErr.message);

    const { data: numerosExtra, error: numerosErr } = await auth.supabase
      .from('guia_numeros_extra')
      .select('*')
      .eq('guia_id', id)
      .order('orden', { ascending: true });
    if (numerosErr) throw new Error(numerosErr.message);

    const { data: materialesExtra, error: materialesErr } = await auth.supabase
      .from('guia_materiales_extra')
      .select('*')
      .eq('guia_id', id)
      .order('orden', { ascending: true });
    if (materialesErr) throw new Error(materialesErr.message);

    let archivoUrl = null;
    try {
      archivoUrl = await getSignedReadUrl(guia.object_key);
    } catch {
      archivoUrl = null;
    }

    let packingListUrl = null;
    if (guia.pl_object_key) {
      try {
        packingListUrl = await getSignedReadUrl(guia.pl_object_key);
      } catch {
        packingListUrl = null;
      }
    }

    return NextResponse.json({ ...guia, archivoUrl, packingListUrl, items: items || [], numerosExtra: numerosExtra || [], materialesExtra: materialesExtra || [] });
  } catch (err) {
    return serverError(err, 'No se pudo obtener la guía.');
  }
}

const CAMPOS_EDITABLES = [
  'numeroGuia', 'camion', 'oc', 'descripcion', 'observaciones',
  'proveedor', 'ubicacion', 'fechaRecibido', 'fechaChequeo', 'numeroParte',
];
const CAMPO_A_COLUMNA = {
  numeroGuia: 'numero_guia',
  camion: 'camion',
  oc: 'oc',
  descripcion: 'descripcion',
  observaciones: 'observaciones',
  proveedor: 'proveedor',
  ubicacion: 'ubicacion',
  fechaRecibido: 'fecha_recibido',
  fechaChequeo: 'fecha_chequeo',
  numeroParte: 'numero_parte',
};

// PUT: completa/edita los datos de la guía (N° de guía, camión, OC,
// proveedor, fechas, N° de parte, observaciones) — a propósito los
// llena quien la TOMÓ para chequearla, no quien subió el archivo (esa
// persona muchas veces solo saca una foto rápido sin tener todos los
// datos a mano). Mismo criterio de permiso que el checklist: solo
// mientras está EN_PROCESO, y solo quien la tomó (o Admin).
export async function PUT(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['guias-despacho']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const body = await req.json();

    const { data: guia, error: fetchErr } = await auth.supabase
      .from('guias_despacho')
      .select('estado, tomada_por')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr) throw new Error(fetchErr.message);
    if (!guia) return NextResponse.json({ error: 'Guía no encontrada' }, { status: 404 });

    const usuario = auth.user.name || auth.user.username;
    if (guia.estado !== 'EN_PROCESO') {
      return NextResponse.json({ error: 'Solo se puede editar mientras el chequeo está en proceso.' }, { status: 409 });
    }
    if (!hasAdminAccess(auth.user.role) && guia.tomada_por !== usuario) {
      return NextResponse.json({ error: 'Solo quien tomó esta guía puede completar sus datos.' }, { status: 403 });
    }

    const updates = {};
    for (const campo of CAMPOS_EDITABLES) {
      if (!(campo in body)) continue;
      const valor = body[campo];
      const columna = CAMPO_A_COLUMNA[campo];
      if (campo === 'numeroGuia' || campo === 'camion') {
        updates[columna] = valor ? String(valor).trim().toUpperCase() : null;
      } else if (campo.startsWith('fecha')) {
        updates[columna] = valor || null;
      } else {
        updates[columna] = valor ? String(valor).trim() : null;
      }
    }
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'Nada para actualizar' }, { status: 400 });
    }

    const { data: actualizada, error } = await auth.supabase
      .from('guias_despacho')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json(actualizada);
  } catch (err) {
    return serverError(err, 'No se pudieron guardar los datos de la guía.');
  }
}

// DELETE: solo Admin — borra el archivo original de R2 y la fila (los
// items del checklist y las evidencias caen en cascada).
export async function DELETE(req, { params }) {
  const auth = await requireRole([ROLES.ADMIN]);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { data: guia, error: fetchErr } = await auth.supabase
      .from('guias_despacho')
      .select('object_key, pl_object_key')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr) throw new Error(fetchErr.message);
    if (!guia) return NextResponse.json({ error: 'Guía no encontrada' }, { status: 404 });

    try { await deleteFromR2(guia.object_key); } catch {}
    if (guia.pl_object_key) {
      try { await deleteFromR2(guia.pl_object_key); } catch {}
    }

    const { error: delEvidErr } = await auth.supabase.from('evidencias').delete().eq('tipo', 'guia').eq('recordId', id);
    if (delEvidErr) throw new Error(delEvidErr.message);

    const { error: delErr } = await auth.supabase.from('guias_despacho').delete().eq('id', id);
    if (delErr) throw new Error(delErr.message);

    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(err, 'No se pudo eliminar la guía.');
  }
}
