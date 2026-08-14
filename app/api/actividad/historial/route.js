import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';
import { nowChile } from '@/lib/helpers';

const DIAS_DEFAULT = 14;

// Lista cruda (no agregada) de los 3 tipos de registro del avance por
// turno que hoy NO tienen ninguna forma de corregirse en otro lado
// (reubicaciones, chequeos de guías, carga/descarga de camión) — para el
// panel de Historial de Actividad (solo Admin/Soporte). Recepciones y
// despachos ya se editan/borran desde Historial (movimientos); los
// protocolos finalizados no se borran del registro de auditoría, se
// corrigen reabriendo el protocolo.
export async function GET(req) {
  const auth = await requireRole(MODULE_ACCESS['historial-actividad']);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const dias = Math.min(60, Math.max(1, Number(searchParams.get('dias')) || DIAS_DEFAULT));
    const desdeUTC = new Date(Date.now() - dias * 86400000).toISOString();
    const supabase = auth.supabase;

    const [cambios, guias, cargasDescargas] = await Promise.all([
      fetchAllRows(() =>
        supabase
          .from('cambios_ubicacion')
          .select('id, usuario, item_codigo_noatum, ubicacion_anterior, ubicacion_nueva, created_at')
          .gte('created_at', desdeUTC)
          .order('created_at', { ascending: false })
      ),
      fetchAllRows(() =>
        supabase
          .from('guias_despacho')
          .select('id, codigo, numero_guia, camion, finalizada_por, finalizada_en')
          .eq('estado', 'FINALIZADO')
          .gte('finalizada_en', desdeUTC)
          .order('finalizada_en', { ascending: false })
      ),
      fetchAllRows(() =>
        supabase
          .from('cargas_descargas_camion')
          .select('id, usuario, tipo, created_at')
          .gte('created_at', desdeUTC)
          .order('created_at', { ascending: false })
      ),
    ]);

    const conFechaChile = (createdAt) => {
      const { fecha, hora } = nowChile(new Date(createdAt));
      return { fecha, hora };
    };

    return NextResponse.json({
      dias,
      reubicaciones: cambios.map((c) => ({
        id: c.id,
        usuario: c.usuario,
        itemCodigo: c.item_codigo_noatum,
        ubicacionAnterior: c.ubicacion_anterior,
        ubicacionNueva: c.ubicacion_nueva,
        ...conFechaChile(c.created_at),
      })),
      chequeos: guias.map((g) => ({
        id: g.id,
        usuario: g.finalizada_por,
        guia: g.numero_guia || g.codigo,
        camion: g.camion,
        ...conFechaChile(g.finalizada_en),
      })),
      cargaDescarga: cargasDescargas.map((cd) => ({
        id: cd.id,
        usuario: cd.usuario,
        tipo: cd.tipo,
        ...conFechaChile(cd.created_at),
      })),
    });
  } catch (err) {
    return serverError(err, 'No se pudo obtener el historial de actividad.');
  }
}
