import { requireRole } from '@/lib/auth/requireRole';
import { MODULE_ACCESS } from '@/lib/permissions';
import { serverError } from '@/lib/apiError';
import { computeRanking } from '../route';
import { getHistoricoMensual } from '../../historico-mensual/route';
import { buildRankingWorkbook } from '@/lib/excel/rankingReporteExcel';
import { nowChile } from '@/lib/helpers';

// Reutiliza computeRanking/getHistoricoMensual, así el Excel coincide con la pantalla.
// Armado del archivo en lib/excel/rankingReporteExcel.js (función pura, testeable sin Supabase).
export async function GET(req) {
  const auth = await requireRole(MODULE_ACCESS.ranking);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || 'semana';
    const supabase = auth.supabase;

    // "historico" no lee movimientos en vivo, pero igual pedimos computeRanking('mes')
    // para el estado actual de cada cuadrilla (no depende del período).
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
