import React, { useEffect, useState } from 'react';
import { MapPin, ClipboardCheck, Truck, Trash2, Undo2, History } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { actividadService } from '@/lib/services/actividadService';

const DIAS = 14;

// Corrige los 3 tipos de registro que alimentan el avance por turno y
// que hoy no tienen ninguna forma de editarse/borrarse en otro lado
// (reubicaciones de materiales, chequeos de guías, carga/descarga de
// camión). Recepciones/despachos ya se manejan desde Historial; los
// protocolos finalizados se corrigen reabriéndolos (Centro de
// Preservación), nunca borrando el registro de auditoría.
export default function HistorialActividadView({ showToast, activitySignal }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null); // { tipo, id, label }
  const [working, setWorking] = useState(false);

  const cargar = async (isFirstLoad = true) => {
    if (isFirstLoad) { setLoading(true); setError(null); }
    try {
      const res = await actividadService.getHistorial(DIAS);
      setData(res);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      if (isFirstLoad) setLoading(false);
    }
  };

  useEffect(() => { cargar(true); }, []);

  // Esta pantalla no escuchaba Realtime para nada — si alguien borraba
  // una reubicación, deshacía un chequeo o eliminaba una carga/descarga
  // desde OTRO dispositivo, acá no se enteraba hasta recargar la página
  // a mano. `activitySignal` sube con cualquier cambio relevante (ver
  // useRealtimeSync.js), así que un cambio en cualquier dispositivo se
  // refleja acá al toque, igual que en Recepciones/Despachos.
  const isFirstActivitySignal = React.useRef(true);
  useEffect(() => {
    if (isFirstActivitySignal.current) { isFirstActivitySignal.current = false; return; }
    cargar(false);
  }, [activitySignal]);

  const confirmar = async () => {
    if (!confirmTarget) return;
    setWorking(true);
    try {
      if (confirmTarget.tipo === 'reubicacion') await actividadService.deleteReubicacion(confirmTarget.id);
      else if (confirmTarget.tipo === 'chequeo') await actividadService.deshacerChequeo(confirmTarget.id);
      else if (confirmTarget.tipo === 'cargaDescarga') await actividadService.deleteCargaDescarga(confirmTarget.id);
      showToast?.('Listo.', 'success');
      setConfirmTarget(null);
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setWorking(false);
    }
  };

  // Con defaults defensivos: si la respuesta viene sin alguna de las
  // listas (API a medio migrar, respuesta inesperada), la sección
  // simplemente no aparece — antes esto reventaba la vista entera con
  // "Cannot read properties of undefined (reading 'length')".
  const reubicaciones = data?.reubicaciones || [];
  const chequeos = data?.chequeos || [];
  const cargaDescarga = data?.cargaDescarga || [];
  const vacio = data && !reubicaciones.length && !chequeos.length && !cargaDescarga.length;

  return (
    <div className="space-y-6 font-sans animate-fade-in w-full max-w-3xl">
      <PageHeader
        eyebrow="Solo Admin / Soporte"
        title="Historial de Actividad"
        subtitle={`Últimos ${DIAS} días — editar o borrar acá corrige lo que suma el avance por turno.`}
      />

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm font-semibold text-slate-500 dark:text-slate-400">
          Cargando…
        </div>
      ) : error ? (
        <EmptyState icon={History} title="No se pudo cargar el historial" subtitle={error} />
      ) : vacio ? (
        <EmptyState icon={History} title="Sin registros en este período" />
      ) : (
        <>
          {reubicaciones.length > 0 && (
            <section className="space-y-2.5 anim-stagger">
              <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-450">
                <MapPin size={14} /> Reubicaciones de materiales
              </h3>
              {reubicaciones.map((r) => (
                <Card key={r.id} padding="p-3.5" rounded="rounded-xl" shadow="shadow-none" className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200">
                      {r.itemCodigo}: {r.ubicacionAnterior || '—'} → {r.ubicacionNueva}
                    </p>
                    <p className="text-[11px] text-slate-450">{r.usuario} · {r.fecha} {r.hora}</p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    onClick={() => setConfirmTarget({ tipo: 'reubicacion', id: r.id, label: `${r.itemCodigo}: ${r.ubicacionAnterior || '—'} → ${r.ubicacionNueva}` })}
                  >
                    Borrar
                  </Button>
                </Card>
              ))}
            </section>
          )}

          {chequeos.length > 0 && (
            <section className="space-y-2.5 anim-stagger">
              <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-450">
                <ClipboardCheck size={14} /> Chequeos de guías finalizados
              </h3>
              {chequeos.map((c) => (
                <Card key={c.id} padding="p-3.5" rounded="rounded-xl" shadow="shadow-none" className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200">
                      Guía {c.guia} · Camión {c.camion || '—'}
                    </p>
                    <p className="text-[11px] text-slate-450">{c.usuario} · {c.fecha} {c.hora}</p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={Undo2}
                    onClick={() => setConfirmTarget({ tipo: 'chequeo', id: c.id, label: `Deshacer el chequeo de la guía ${c.guia}` })}
                  >
                    Deshacer
                  </Button>
                </Card>
              ))}
            </section>
          )}

          {cargaDescarga.length > 0 && (
            <section className="space-y-2.5 anim-stagger">
              <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-450">
                <Truck size={14} /> Carga / Descarga de camión
              </h3>
              {cargaDescarga.map((cd) => (
                <Card key={cd.id} padding="p-3.5" rounded="rounded-xl" shadow="shadow-none" className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200 capitalize">{cd.tipo}</p>
                    <p className="text-[11px] text-slate-450">{cd.usuario} · {cd.fecha} {cd.hora}</p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    onClick={() => setConfirmTarget({ tipo: 'cargaDescarga', id: cd.id, label: `${cd.tipo} de ${cd.usuario}` })}
                  >
                    Borrar
                  </Button>
                </Card>
              ))}
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!confirmTarget}
        tone="danger"
        title={confirmTarget?.tipo === 'chequeo' ? 'Deshacer chequeo' : 'Eliminar registro'}
        description={confirmTarget?.label}
        confirmLabel={confirmTarget?.tipo === 'chequeo' ? 'Deshacer' : 'Eliminar'}
        loading={working}
        onConfirm={confirmar}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
}
