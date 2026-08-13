"use client";

import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import ChartPanel from '@/components/dashboard/ChartPanel';

const AXIS_TICK = { fontSize: 10, fontWeight: '500', fill: '#64748b' };

export function CartesianGridThemed() {
  return (
    <>
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" className="dark:hidden" />
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#27272a" className="hidden dark:block" />
    </>
  );
}

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="dashboard-chart-tooltip-glass p-2.5 text-xs">
        <p className="font-bold text-slate-800 dark:text-slate-200 mb-1.5">{label}</p>
        <div className="space-y-1">
          {payload.map((item, index) => (
            <div key={index} className="flex items-center gap-4 justify-between">
              <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: item.fill || item.stroke || '#3b82f6' }} />
                {item.name}:
              </span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {item.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
};

export default function DashboardCharts({
  trend,
  netTrend,
  statusDistribution,
  providerDistribution,
  onSelectEstado,
  onSelectProveedor,
  activeEstado,
  activeProveedor,
}) {
  const trendEmpty = !trend?.data?.length || trend.data.every((d) => d.Entradas === 0 && d.Salidas === 0);
  const netEmpty = !netTrend?.length;
  const statusEmpty = !statusDistribution?.length || statusDistribution.every((d) => d.cantidad === 0);
  const providerEmpty = !providerDistribution?.length;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <ChartPanel title="Recepciones vs. Despachos" subtitle="Unidades movidas por período" isEmpty={trendEmpty} height={260}>
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={trend?.data || []} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
            <defs>
              <linearGradient id="colorEntradas" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="colorSalidas" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGridThemed />
            <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} stroke="#64748b" />
            <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} stroke="#64748b" allowDecimals={false} />
            <Tooltip content={<CustomTooltip />} />
            <Legend
              verticalAlign="top"
              align="right"
              height={28}
              iconType="circle"
              iconSize={8}
              formatter={(v) => <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{v}</span>}
            />
            <Area type="monotone" dataKey="Entradas" name="Entradas" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorEntradas)" activeDot={{ r: 4, strokeWidth: 0 }} />
            <Area type="monotone" dataKey="Salidas" name="Salidas" stroke="#f43f5e" strokeWidth={2.5} fillOpacity={1} fill="url(#colorSalidas)" activeDot={{ r: 4, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartPanel>

      <ChartPanel title="Tendencia neta del período" subtitle="Variación acumulada (entradas − salidas)" isEmpty={netEmpty} height={260}>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={netTrend || []} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
            <CartesianGridThemed />
            <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} stroke="#64748b" />
            <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} stroke="#64748b" allowDecimals={false} />
            <Tooltip content={<CustomTooltip />} />
            <Line type="monotone" dataKey="Neto" name="Neto" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3, strokeWidth: 1 }} activeDot={{ r: 5 }} />
          </LineChart>
        </ResponsiveContainer>
      </ChartPanel>

      <ChartPanel
        title="Preservaciones por estado"
        subtitle="Clic en una barra para filtrar el dashboard"
        isEmpty={statusEmpty}
        height={240}
      >
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={statusDistribution || []} margin={{ top: 4, right: 8, left: -25, bottom: 20 }}>
            <CartesianGridThemed />
            <XAxis
              dataKey="estado"
              tick={{ fontSize: 9, fontWeight: '600', fill: '#64748b' }}
              tickLine={false}
              axisLine={false}
              interval={0}
              angle={-20}
              textAnchor="end"
              height={45}
              stroke="#64748b"
            />
            <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} stroke="#64748b" allowDecimals={false} />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(100,116,139,0.05)' }} />
            <Bar
              dataKey="cantidad"
              name="Cantidad"
              radius={[4, 4, 0, 0]}
              cursor="pointer"
              maxBarSize={45}
              onClick={(d) => onSelectEstado?.(d.estado)}
            >
              {(statusDistribution || []).map((d, i) => (
                <Cell key={i} fill={d.fill} opacity={activeEstado && activeEstado !== d.estado ? 0.35 : 1} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartPanel>

      <ChartPanel
        title="Materiales por proveedor"
        subtitle="Top proveedores por cantidad de materiales · clic para filtrar"
        isEmpty={providerEmpty}
        height={220}
      >
        <ResponsiveContainer width="100%" height={220}>
          <BarChart
            data={providerDistribution || []}
            layout="vertical"
            margin={{ top: 4, right: 16, left: 15, bottom: 0 }}
          >
            <CartesianGridThemed />
            <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} stroke="#64748b" allowDecimals={false} />
            <YAxis
              type="category"
              dataKey="proveedor"
              width={100}
              tick={{ fontSize: 9, fontWeight: '600', fill: '#64748b' }}
              tickLine={false}
              axisLine={false}
              stroke="#64748b"
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(100,116,139,0.05)' }} />
            <Bar
              dataKey="cantidad"
              name="Materiales"
              radius={[0, 4, 4, 0]}
              fill="#3b82f6"
              cursor="pointer"
              maxBarSize={18}
              onClick={(d) => onSelectProveedor?.(d.proveedor)}
            >
              {(providerDistribution || []).map((d, i) => (
                <Cell key={i} fill="#3b82f6" opacity={activeProveedor && activeProveedor !== d.proveedor ? 0.35 : 1} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartPanel>
    </div>
  );
}

