import React, { useEffect, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { Trophy, Flame, Users2 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ChartPanel from '@/components/dashboard/ChartPanel';
import { CartesianGridThemed } from '@/components/dashboard/DashboardCharts';
import { actividadService } from '@/lib/services/actividadService';
import { ASSIGNABLE_ROLES } from '@/lib/permissions';

const PERIODS = [
  { key: 'dia', label: 'Hoy' },
  { key: 'semana', label: 'Semana' },
  { key: 'mes', label: 'Mes' },
];

const ROLE_LABEL_STYLES = {
  admin: 'bg-red-500/10 text-red-500 border-red-500/20',
  operador: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
  preservacion: 'bg-violet-500/10 text-violet-500 border-violet-500/20',
};

function roleLabel(role) {
  return ASSIGNABLE_ROLES.find((r) => r.value === role)?.label || role;
}

const MEDALS = ['🥇', '🥈', '🥉'];

const BREAKDOWN_CHIPS = [
  { key: 'recepciones', label: 'Recepciones' },
  { key: 'despachos', label: 'Despachos' },
  { key: 'materialesMovidos', label: 'Materiales movidos' },
  { key: 'protocolos', label: 'Protocolos' },
];

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="dashboard-chart-tooltip-glass p-2.5 text-xs">
      <p className="font-bold text-slate-800 dark:text-slate-200 mb-1">{p.name}</p>
      <p className="font-mono font-bold text-blue-600 dark:text-blue-400">{p.puntos} pts</p>
    </div>
  );
};

// Ranking de volumen operativo por persona — no es una evaluación de
// desempeño ("quién es mejor"), es un marcador motivacional de "quién
// hace más cosas" (pedido explícito del cliente), sumando recepciones,
// despachos, reubicaciones de materiales y protocolos de preservación
// finalizados. Ver app/api/actividad/ranking/route.js para el cálculo.
export default function RankingView({ user }) {
  const [period, setPeriod] = useState('semana');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await actividadService.getRanking(period);
        if (!cancelled) setData(res);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [period]);

  const ranking = data?.ranking || [];
  const totalAcciones = ranking.reduce((sum, r) => sum + r.total, 0);
  const lider = ranking[0];
  const chartData = ranking.slice(0, 8).map((r) => ({ name: r.name, puntos: r.puntos }));

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full">
      <PageHeader
        eyebrow="Actividad del equipo"
        title="Ranking"
        subtitle="Quién hace más cosas en la bodega — un marcador de volumen para motivar al equipo, no una evaluación de desempeño."
        actions={
          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-850 border border-slate-200 dark:border-slate-800/80 shrink-0" role="group">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPeriod(p.key)}
                className={`px-3 py-1.5 text-xs font-bold transition-all rounded-md cursor-pointer ${
                  period === p.key
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-800/40'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm font-semibold text-slate-500 dark:text-slate-400">
          Calculando ranking…
        </div>
      ) : error ? (
        <EmptyState icon={Trophy} title="No se pudo cargar el ranking" subtitle={error} />
      ) : ranking.length === 0 ? (
        <EmptyState icon={Trophy} title="Todavía no hay actividad en este período" subtitle="El ranking se arma solo, a medida que se registran recepciones, despachos, reubicaciones y protocolos." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            <Card padding="p-4" rounded="rounded-xl" shadow="shadow-none" className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
                <Trophy size={22} />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-450">Líder del período</span>
                <p className="truncate font-mono text-lg font-extrabold text-slate-900 dark:text-white">{lider?.name || '—'}</p>
              </div>
            </Card>
            <Card padding="p-4" rounded="rounded-xl" shadow="shadow-none" className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20">
                <Flame size={22} />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-450">Acciones totales</span>
                <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">{totalAcciones.toLocaleString('es-CL')}</p>
              </div>
            </Card>
            <Card padding="p-4" rounded="rounded-xl" shadow="shadow-none" className="hidden lg:flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                <Users2 size={22} />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-450">Participantes</span>
                <p className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">{ranking.length}</p>
              </div>
            </Card>
          </div>

          <ChartPanel title="Top puntaje" subtitle="Recepción/despacho/reubicación = 1 pt · protocolo finalizado = 3 pts" isEmpty={false} height={Math.max(160, chartData.length * 34)}>
            <ResponsiveContainer width="100%" height={Math.max(160, chartData.length * 34)}>
              <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 16, left: 15, bottom: 0 }}>
                <CartesianGridThemed />
                <XAxis type="number" tick={{ fontSize: 10, fontWeight: '500', fill: '#64748b' }} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 9, fontWeight: '600', fill: '#64748b' }} tickLine={false} axisLine={false} />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(100,116,139,0.05)' }} />
                <Bar dataKey="puntos" name="Puntos" radius={[0, 4, 4, 0]} fill="#3b82f6" maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </ChartPanel>

          <div className="space-y-2.5">
            {ranking.map((r, i) => (
              <Card key={r.username} padding="p-3.5 sm:p-4" rounded="rounded-xl" shadow="shadow-none" className={`flex items-center gap-3 ${r.username === user?.username ? 'border-blue-300 dark:border-blue-700' : ''}`}>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center text-lg font-black text-slate-400 dark:text-slate-500">
                  {MEDALS[i] || <span className="text-sm font-mono">#{i + 1}</span>}
                </div>
                <div className="relative shrink-0">
                  {r.avatar ? (
                    <img src={r.avatar} alt={r.name} className="h-9 w-9 rounded-full object-cover" />
                  ) : (
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-200 dark:bg-slate-800 text-xs font-black text-slate-600 dark:text-slate-300">
                      {String(r.name).slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200">
                      {r.name}{r.username === user?.username ? ' (tú)' : ''}
                    </p>
                    {r.role && (
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${ROLE_LABEL_STYLES[r.role] || 'bg-slate-500/10 text-slate-500 border-slate-500/20'}`}>
                        {roleLabel(r.role)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                    {BREAKDOWN_CHIPS.filter((c) => r[c.key] > 0).map((c) => (
                      <span key={c.key} className="text-[10px] font-semibold text-slate-450">
                        {c.label}: <span className="font-mono text-slate-600 dark:text-slate-300">{r[c.key]}</span>
                      </span>
                    ))}
                  </div>
                </div>
                <p className="shrink-0 font-mono text-lg font-extrabold text-blue-600 dark:text-blue-400">{r.puntos}<span className="text-[10px] font-bold text-slate-400 ml-0.5">pts</span></p>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
