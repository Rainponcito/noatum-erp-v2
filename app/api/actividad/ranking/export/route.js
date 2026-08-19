import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { computeRanking } from '../route';
import { getHistoricoMensual } from '../../historico-mensual/route';
import { buildRankingWorkbook } from '@/lib/excel/rankingReporteExcel';
import { nowChile } from '@/lib/helpers';

// Reporte Excel de Histórico de Turnos — mismos números que ve la pantalla
// (reutiliza computeRanking/getHistoricoMensual, nunca recalcula aparte).
// La construcción del archivo en sí (logo, colores, tablas, dataBars)
// vive en lib/excel/rankingReporteExcel.js como función pura, para poder
// probarla con datos de prueba sin depender de Supabase — acá solo queda
// autenticar, traer los datos y responder el archivo.
export async function GET(req) {
  const auth = await requireRole(MODULE_ACCESS.ranking);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || 'semana';
    const supabase = auth.supabase;

    // "Desde marzo" no vive de movimientos en vivo (ver historia de esta
    // sección) — igual se pide computeRanking('mes') para tener el
    // estado de hoy de cada cuadrilla (en turno / descansando), que no
    // depende del período elegido.
    const [ranking, historico] = await Promise.all([
      computeRanking(supabase, period === 'historico' ? 'mes' : period),
      period === 'historico' ? getHistoricoMensual(supabase) : Promise.resolve(null),
    ]);

    const workbook = await buildRankingWorkbook({
      period,
      ranking,
      historico,
      generadoPor: { name: auth.user.name, username: auth.user.username },
      hoyChile: nowChile(),
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `historico-de-turnos_${period}_${ranking.hasta}.xlsx`;
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return serverError(err, 'No se pudo generar el Excel del histórico de turnos.');
  }
}
