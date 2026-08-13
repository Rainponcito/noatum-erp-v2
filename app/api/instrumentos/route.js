import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { ROLES } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';

const MANAGE_ROLES = [ROLES.ADMIN, ROLES.PRESERVACION];

// Catálogo maestro de instrumentos de medición. Cualquier rol
// autenticado puede leerlo (lo necesita el autocompletado del
// Protocolo Digital); solo Admin/Preservación pueden crearlos o
// editarlos — son datos de calibración que afectan a todos los
// protocolos futuros, no algo que cualquiera deba poder tocar.
export async function GET(req) {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get('includeInactive') === 'true';

    let query = auth.supabase.from('instrumentos_catalogo').select('*').order('nombre');
    if (!includeInactive) query = query.eq('activo', true);

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ instrumentos: data });
  } catch (err) {
    return serverError(err, 'No se pudieron obtener los instrumentos.');
  }
}

export async function POST(req) {
  const auth = await requireRole(MANAGE_ROLES);
  if (!auth.ok) return auth.response;
  try {
    const { nombre, marca, modelo, numero_serie, numero_certificado, fecha_calibracion } = await req.json();
    if (!nombre || !String(nombre).trim()) {
      return NextResponse.json({ error: 'El nombre del instrumento es obligatorio.' }, { status: 400 });
    }

    const { data, error } = await auth.supabase
      .from('instrumentos_catalogo')
      .insert({
        nombre: String(nombre).trim(),
        marca: marca?.trim() || null,
        modelo: modelo?.trim() || null,
        numero_serie: numero_serie?.trim() || null,
        numero_certificado: numero_certificado?.trim() || null,
        fecha_calibracion: fecha_calibracion || null,
      })
      .select()
      .single();
    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'Ya existe un instrumento con ese nombre y número de serie.' }, { status: 409 });
      }
      throw error;
    }

    return NextResponse.json({ instrumento: data });
  } catch (err) {
    return serverError(err, 'No se pudo crear el instrumento.');
  }
}
