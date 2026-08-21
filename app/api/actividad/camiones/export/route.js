import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { getCamiones } from '../route';
import { buildCamionesWorkbook } from '@/lib/excel/camionesReporteExcel';
import { nowChile } from '@/lib/helpers';

// Reutiliza getCamiones para que el Excel coincida con la pantalla.
// Armado del archivo (logo, colores, dataBars) en lib/excel/camionesReporteExcel.js
export async function GET() {
  const auth = await requireRole(MODULE_ACCESS.ranking);
  if (!auth.ok) return auth.response;

  try {
    const camiones = await getCamiones(auth.supabase);

    if (camiones.length === 0) {
      return new Response(JSON.stringify({ error: 'Todavía no hay camiones cargados para exportar.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const workbook = await buildCamionesWorkbook({
      camiones,
      generadoPor: { name: auth.user.name, username: auth.user.username },
      hoyChile: nowChile(),
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `camiones-por-turno_${camiones[camiones.length - 1].fecha}.xlsx`;
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return serverError(err, 'No se pudo generar el Excel de camiones por turno.');
  }
}
