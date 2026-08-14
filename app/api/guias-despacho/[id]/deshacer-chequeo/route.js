import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

// Revierte una guía FINALIZADA de vuelta a EN_PROCESO, limpiando
// finalizada_por/finalizada_en — corrige un chequeo cerrado por error sin
// tener que borrar la guía entera (ni sus materiales/evidencias/archivo
// original). Solo Admin/Soporte, vía el panel de Historial de Actividad.
export async function POST(req, { params }) {
  const auth = await requireRole(MODULE_ACCESS['historial-actividad']);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    const { data: guia, error: fetchErr } = await auth.supabase
      .from('guias_despacho')
      .select('estado')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr) throw new Error(fetchErr.message);
    if (!guia) return NextResponse.json({ error: 'Guía no encontrada' }, { status: 404 });
    if (guia.estado !== 'FINALIZADO') {
      return NextResponse.json({ error: 'Esta guía no está finalizada.' }, { status: 409 });
    }

    const { data, error } = await auth.supabase
      .from('guias_despacho')
      .update({ estado: 'EN_PROCESO', finalizada_por: null, finalizada_en: null })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, 'No se pudo deshacer el chequeo.');
  }
}
