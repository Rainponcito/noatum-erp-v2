import React from 'react';

function Block({ className = '' }) {
  return <div className={`animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800/60 ${className}`} />;
}

export function ChartsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" aria-busy="true" aria-label="Cargando gráficos">
      {Array.from({ length: 4 }).map((_, i) => (
        <Block key={i} className="h-[260px] w-full" />
      ))}
    </div>
  );
}

export default function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando dashboard">
      {/* Header Skeleton */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between py-2">
        <div className="space-y-2">
          <Block className="h-7 w-48" />
          <Block className="h-4 w-72" />
        </div>
        <Block className="h-9 w-24 rounded-lg self-start sm:self-auto" />
      </div>

      {/* Filter Bar Skeleton */}
      <Block className="h-16 w-full" />

      {/* KPIs Grid */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-8">
        {Array.from({ length: 8 }).map((_, i) => (
          <Block key={i} className="h-28 w-full" />
        ))}
      </div>

      {/* Charts Skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Block key={i} className="h-64 w-full" />
        ))}
      </div>

      {/* Secondary Panels Grid (3 columns) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Block className="h-72 w-full" />
        <Block className="h-72 w-full" />
        <Block className="h-72 w-full" />
      </div>

      {/* Top Movers & Table Skeleton */}
      <Block className="h-48 w-full" />
      <Block className="h-64 w-full" />
    </div>
  );
}

