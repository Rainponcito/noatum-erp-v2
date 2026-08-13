"use client";

import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import ChartPanel from '@/components/dashboard/ChartPanel';
import { CartesianGridThemed } from '@/components/dashboard/DashboardCharts';
import { CHART_TOOLTIP_STYLE } from '@/lib/dashboardMetrics';

const AXIS_TICK = { fontSize: 11, fontWeight: 'bold' };

// Los 3 gráficos del Resumen del Centro de Preservación, cargados solo
// cuando hace falta (next/dynamic, ssr:false) desde
// CentroPreservacionResumen.jsx, igual que DashboardCharts.jsx en el
// Dashboard general — mismo Recharts + d3, mismo criterio de no penalizar
// el bundle inicial. Solo grafica datos de preservación (nunca
// recepciones/despachos/stock de otros módulos).
export default function PreservacionCharts({ trendSemanal, statusDistribution, vencidosPorProveedor }) {
  const trendEmpty = !trendSemanal?.length || trendSemanal.every((d) => d.cantidad === 0);
  const statusEmpty = !statusDistribution?.length || statusDistribution.every((d) => d.cantidad === 0);
  const proveedorEmpty = !vencidosPorProveedor?.length;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <ChartPanel title="Protocolos finalizados por semana" subtitle="Últimas 8 semanas" isEmpty={trendEmpty} height={220}>
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={trendSemanal || []} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="colorProtocolos" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2563eb" stopOpacity={0.8} />
                <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGridThemed />
            <XAxis dataKey="label" tick={AXIS_TICK} stroke="#64748b" />
            <YAxis tick={AXIS_TICK} stroke="#64748b" allowDecimals={false} />
            <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
            <Area type="monotone" dataKey="cantidad" name="Protocolos" stroke="#2563eb" strokeWidth={3} fillOpacity={1} fill="url(#colorProtocolos)" />
          </AreaChart>
        </ResponsiveContainer>
      </ChartPanel>

      <ChartPanel title="Materiales por estado" subtitle="Solo materiales que requieren preservación" isEmpty={statusEmpty} height={220}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={statusDistribution || []} margin={{ top: 4, right: 8, left: -20, bottom: 28 }}>
            <CartesianGridThemed />
            <XAxis dataKey="estado" tick={{ fontSize: 10, fontWeight: 'bold' }} interval={0} angle={-30} textAnchor="end" height={50} stroke="#64748b" />
            <YAxis tick={AXIS_TICK} stroke="#64748b" allowDecimals={false} />
            <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ fill: 'rgba(100,116,139,0.1)' }} />
            <Bar dataKey="cantidad" radius={[4, 4, 0, 0]}>
              {(statusDistribution || []).map((d, i) => <Cell key={i} fill={d.fill} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartPanel>

      <ChartPanel title="Vencidos por proveedor" subtitle="Top proveedores con más preservación atrasada" isEmpty={proveedorEmpty} height={220} className="xl:col-span-2">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={vencidosPorProveedor || []} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
            <CartesianGridThemed />
            <XAxis type="number" tick={AXIS_TICK} stroke="#64748b" allowDecimals={false} />
            <YAxis type="category" dataKey="proveedor" width={140} tick={{ fontSize: 10, fontWeight: 'bold' }} stroke="#64748b" />
            <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ fill: 'rgba(100,116,139,0.1)' }} />
            <Bar dataKey="cantidad" radius={[0, 4, 4, 0]} fill="#f43f5e" />
          </BarChart>
        </ResponsiveContainer>
      </ChartPanel>
    </div>
  );
}
