import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Table, { THead, TBody } from '@/components/ui/Table';
import EmptyState from '@/components/ui/EmptyState';

// Extraído de AdminView (antes era una pestaña interna de Administración).
// Ahora es su propio módulo del menú, visible solo para Admin (ver
// lib/permissions.js).
//
// De paso corrige un bug real: la función que traía los registros nunca
// se llamaba (no había ningún useEffect que la disparara), así que esta
// pantalla siempre mostraba "Sin registros" sin importar los datos reales.
export default function AuditoriaView({ user }) {
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/auditoria');
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Error al cargar la auditoría');
        }
        const data = await res.json();
        if (!cancelled) setAuditLogs(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full">
      <PageHeader
        eyebrow="Trazabilidad"
        title="Auditoría"
        subtitle="Bitácora de acciones administrativas y de negocio registradas en el sistema."
      />

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm font-semibold text-slate-500 dark:text-slate-400">
          Cargando auditoría…
        </div>
      ) : error ? (
        <EmptyState icon={History} title="No se pudo cargar la auditoría" subtitle={error} />
      ) : auditLogs.length === 0 ? (
        <EmptyState icon={History} title="Sin registros de auditoría" subtitle="Las acciones administrativas aparecerán aquí una vez registradas." />
      ) : (
        <div className="max-w-5xl">
          <p className="text-xs font-bold text-slate-400 dark:text-slate-500 font-mono select-none mb-3">
            Mostrando los últimos {auditLogs.length} eventos de auditoría registrados
          </p>
          <Table maxH="650px">
            <THead>
              <tr>
                <th className="px-4 py-3 text-left border-r border-slate-200 dark:border-slate-800 w-44 font-sans">Fecha / Hora</th>
                <th className="px-4 py-3 text-left border-r border-slate-200 dark:border-slate-800 w-32 font-sans">Usuario</th>
                <th className="px-4 py-3 text-left border-r border-slate-200 dark:border-slate-800 w-40 font-sans">Acción</th>
                <th className="px-4 py-3 text-left font-sans">Detalle de Operación</th>
              </tr>
            </THead>
            <TBody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-primary-500/5 dark:hover:bg-primary-500/5 transition-colors">
                  <td className="px-4 py-3.5 border-r border-slate-150 dark:border-slate-800 font-mono text-slate-550 dark:text-slate-400 font-semibold">{log.fechaHora}</td>
                  <td className="px-4 py-3.5 border-r border-slate-150 dark:border-slate-800 font-bold text-slate-800 dark:text-slate-300 font-sans">{log.usuario}</td>
                  <td className="px-4 py-3.5 border-r border-slate-150 dark:border-slate-800 font-mono">
                    <span className="inline-block rounded-full bg-slate-100 dark:bg-slate-950 px-2 py-0.5 border border-slate-200 dark:border-slate-850 font-bold text-[10px] text-slate-600 dark:text-slate-400">
                      {log.accion}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-slate-650 dark:text-slate-350 font-medium font-sans">{log.detalle}</td>
                </tr>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
