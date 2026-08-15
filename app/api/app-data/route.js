import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/requireRole';
import { serverError } from '@/lib/apiError';
import { fetchAllRows } from '@/lib/supabase/fetchAll';

async function fetchItems(supabase) {
  const items = await fetchAllRows(() => supabase.from('items').select('*').order('id', { ascending: true }));
  return items.map((it) => ({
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
}

async function fetchEjecuciones(supabase) {
  const rows = await fetchAllRows(() => supabase.from('ejecuciones').select('*').order('id', { ascending: true }));
  const ids = rows.map((r) => r.id).filter(Boolean);
  const [generalEvidence, preservacionEvidence] = await Promise.all([
    ids.length
      ? supabase.from('evidencias').select('recordId').eq('tipo', 'ejecucion').in('recordId', ids)
      : Promise.resolve({ data: [] }),
    ids.length
      ? supabase.from('evidencias_preservacion').select('preservacion_id').in('preservacion_id', ids)
      : Promise.resolve({ data: [] }),
  ]);
  const actualPhotoCountByExecution = new Map();
  for (const ev of generalEvidence.data || []) {
    actualPhotoCountByExecution.set(ev.recordId, (actualPhotoCountByExecution.get(ev.recordId) || 0) + 1);
  }
  for (const ev of preservacionEvidence.data || []) {
    actualPhotoCountByExecution.set(ev.preservacion_id, (actualPhotoCountByExecution.get(ev.preservacion_id) || 0) + 1);
  }
  return rows.map((r) => {
    let actividades = [];
    if (r.actividades) {
      const str = String(r.actividades).trim();
      if (str.startsWith('[')) {
        try {
          actividades = JSON.parse(str);
        } catch (e) {
          actividades = str.split(',').map((s) => s.trim()).filter(Boolean);
        }
      } else {
        actividades = str.split(',').map((s) => s.trim()).filter(Boolean);
      }
    }
    return { ...r, actividades, fotoCount: actualPhotoCountByExecution.get(r.id) || 0 };
  });
}

async function fetchMovimientos(supabase) {
  return fetchAllRows(() => supabase.from('movimientos').select('*').order('id', { ascending: true }));
}

async function fetchCatalogos(supabase) {
  const { data: rows, error } = await supabase.from('catalogos').select('categoria, codigo, valor');
  if (error) throw error;
  const map = {};
  const withCodes = {};
  for (const r of rows) {
    if (!map[r.categoria]) map[r.categoria] = [];
    map[r.categoria].push(r.valor);
    if (r.codigo) {
      if (!withCodes[r.categoria]) withCodes[r.categoria] = [];
      withCodes[r.categoria].push({ codigo: r.codigo, valor: r.valor });
    }
  }
  return { ...map, __withCodes: withCodes };
}

async function fetchValidaciones(supabase) {
  const { data: rows, error } = await supabase.from('validaciones').select('*');
  if (error) throw error;
  return rows;
}

async function settle(label, promise) {
  try {
    return { label, ok: true, value: await promise };
  } catch (err) {
    console.error(`[app-data:${label}]`, err);
    return { label, ok: false };
  }
}

// Junta en UNA sola consulta al servidor los 5 fetches que useAppData.js
// pedía por separado (items, ejecuciones, movimientos, catalogos,
// validaciones), cada uno contra su propio endpoint. El problema: cada uno
// de esos endpoints llama a requireRole() de forma independiente, y
// requireRole() hace 2 viajes a Supabase (sesiones_activas + usuarios) para
// verificar la sesión — 5 endpoints en paralelo eran 10 consultas de
// autenticación redundantes, TODAS verificando la misma sesión, antes de
// siquiera tocar los datos reales. Eso explicaba por qué la carga tardaba
// prácticamente lo mismo sin importar cuántas filas trajera cada tabla
// (incluso con 0 filas): el costo dominante era la verificación de sesión
// repetida, no la consulta de datos en sí. Acá se verifica la sesión UNA
// sola vez y las 5 consultas de datos se siguen pidiendo en paralelo entre
// sí (no se perdió nada de la concurrencia real).
//
// Si una consulta individual falla, no tira abajo a las demás — misma
// lógica de "degradar con lo que se pudo" que tenía el cliente antes al
// pedir cada recurso por separado.
export async function GET() {
  const auth = await requireRole();
  if (!auth.ok) return auth.response;

  const supabase = auth.supabase;
  const t0 = Date.now();
  const [items, ejecuciones, movimientos, catalogos, validaciones] = await Promise.all([
    settle('items', fetchItems(supabase)),
    settle('ejecuciones', fetchEjecuciones(supabase)),
    settle('movimientos', fetchMovimientos(supabase)),
    settle('catalogos', fetchCatalogos(supabase)),
    settle('validaciones', fetchValidaciones(supabase)),
  ]);

  try {
    return NextResponse.json({
      items: items.ok ? items.value : [],
      ejecuciones: ejecuciones.ok ? ejecuciones.value : [],
      movimientos: movimientos.ok ? movimientos.value : [],
      catalogos: catalogos.ok ? catalogos.value : null,
      validaciones: validaciones.ok ? validaciones.value : [],
      status: { online: true, database: 'postgresql-supabase' },
      _serverMs: Date.now() - t0,
    });
  } catch (err) {
    return serverError(err, 'No se pudieron cargar los datos de la aplicación.');
  }
}
