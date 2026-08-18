import React, { useEffect, useState } from 'react';
import { PackagePlus, PackageMinus, Truck, Clock, CircleDot } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { cargaDescargaService } from '@/lib/services/cargaDescargaService';
import { nowChile } from '@/lib/helpers';

// Registro suelto de carga/descarga de camión para operadores de grúa
// horquilla/telescópica — un botón, sin ligarlo a un despacho/recepción
// puntual (esos ya tienen su propio flujo). Solo cuenta volumen de
// trabajo físico para el avance por turno (ver RankingView.jsx).
export default function CargaDescargaView({ showToast }) {
  const [resumen, setResumen] = useState(null);
  const [loadingResumen, setLoadingResumen] = useState(true);
  const [registrando, setRegistrando] = useState(null); // 'carga' | 'descarga' | null

  const cargarResumen = async () => {
    try {
      const data = await cargaDescargaService.getHoy();
      setResumen(data);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLoadingResumen(false);
    }
  };

  useEffect(() => { cargarResumen(); }, []);

  // "Actividad del turno" venía de un estado local (`reciente`) que solo
  // vivía en esta pestaña — recargar la página o volver a abrir la app la
  // dejaba vacía aunque los registros siguieran guardados. Ahora sale de
  // `resumen.registros` (lo que el servidor realmente tiene guardado en
  // las últimas 12h para esta persona, ver VENTANA_TURNO_MS en
  // app/api/carga-descarga/route.js), así que sobrevive a cualquier
  // recarga; acá solo se agrega la fila nueva al toque para que se
  // sienta instantáneo, sin esperar el round-trip.
  const registrar = async (tipo) => {
    if (registrando) return;
    setRegistrando(tipo);
    try {
      await cargaDescargaService.registrar(tipo);
      const hora = nowChile().hora.slice(0, 5);
      setResumen((r) => ({
        ...(r || { carga: 0, descarga: 0, registros: [] }),
        [tipo]: (r?.[tipo] || 0) + 1,
        registros: [{ tipo, hora }, ...(r?.registros || [])],
      }));
      showToast?.(tipo === 'carga' ? 'Carga de camión registrada.' : 'Descarga de camión registrada.', 'success');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setRegistrando(null);
    }
  };

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full">
      <PageHeader
        eyebrow="Grúa horquilla / telescópica"
        title="Carga y Descarga de Camión"
        subtitle="Toca el botón apenas termines — queda registrado al instante, sin formularios."
      />

      {/* Tres columnas parejas (Carga / Descarga / Actividad) en vez de un
          2+1 desbalanceado — el badge de Turno A/B ya se muestra siempre
          en el header, así que acá no se repite. */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:items-stretch anim-stagger">
        <Card
          padding="p-6 sm:p-7"
          rounded="rounded-2xl"
          className="relative flex flex-col items-center gap-3.5 overflow-hidden border-rose-200 bg-gradient-to-b from-rose-50/70 to-white text-center dark:border-rose-900/40 dark:from-rose-950/20 dark:to-slate-900 transition-transform duration-300 hover:-translate-y-0.5"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-lg shadow-rose-500/25">
            <PackageMinus size={30} />
          </div>
          <div>
            <p className="text-base font-extrabold text-slate-800 dark:text-slate-200">Carga de camión</p>
            <p className="text-xs text-slate-450">Material sale hacia el camión</p>
          </div>
          <Button
            type="button"
            variant="danger"
            size="lg"
            className="w-full"
            disabled={!!registrando}
            loading={registrando === 'carga'}
            onClick={() => registrar('carga')}
            icon={PackageMinus}
          >
            {registrando === 'carga' ? 'Registrando…' : 'Registrar carga'}
          </Button>
          <div className="w-full border-t border-rose-200/70 dark:border-rose-900/40 pt-3">
            <p className="font-mono text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {loadingResumen ? '—' : resumen?.carga ?? 0}
            </p>
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-450">Registradas en el turno</p>
          </div>
        </Card>

        <Card
          padding="p-6 sm:p-7"
          rounded="rounded-2xl"
          className="relative flex flex-col items-center gap-3.5 overflow-hidden border-emerald-200 bg-gradient-to-b from-emerald-50/70 to-white text-center dark:border-emerald-900/40 dark:from-emerald-950/20 dark:to-slate-900 transition-transform duration-300 hover:-translate-y-0.5"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/25">
            <PackagePlus size={30} />
          </div>
          <div>
            <p className="text-base font-extrabold text-slate-800 dark:text-slate-200">Descarga de camión</p>
            <p className="text-xs text-slate-450">Material entra desde el camión</p>
          </div>
          <Button
            type="button"
            variant="confirm"
            size="lg"
            className="w-full"
            disabled={!!registrando}
            loading={registrando === 'descarga'}
            onClick={() => registrar('descarga')}
            icon={PackagePlus}
          >
            {registrando === 'descarga' ? 'Registrando…' : 'Registrar descarga'}
          </Button>
          <div className="w-full border-t border-emerald-200/70 dark:border-emerald-900/40 pt-3">
            <p className="font-mono text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {loadingResumen ? '—' : resumen?.descarga ?? 0}
            </p>
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-450">Registradas en el turno</p>
          </div>
        </Card>

        <Card padding="p-5" rounded="rounded-2xl" className="flex flex-col border-slate-200 dark:border-slate-800 sm:col-span-2 lg:col-span-1">
          <p className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-450">
            <Clock size={13} /> Actividad del turno
          </p>
          {loadingResumen ? (
            <div className="flex flex-1 items-center justify-center py-6 text-xs font-semibold text-slate-450">Cargando…</div>
          ) : !resumen?.registros?.length ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState icon={Truck} title="Todavía nada registrado en este turno" subtitle="Cada carga/descarga que registres va a aparecer acá al instante." />
            </div>
          ) : (
            <div className="space-y-2 anim-stagger">
              {resumen.registros.slice(0, 8).map((r, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/40 px-3 py-2">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${r.tipo === 'carga' ? 'bg-rose-500/10 text-rose-500' : 'bg-emerald-500/10 text-emerald-500'}`}>
                    {r.tipo === 'carga' ? <PackageMinus size={15} /> : <PackagePlus size={15} />}
                  </span>
                  <span className="text-xs font-bold capitalize text-slate-700 dark:text-slate-200">{r.tipo} de camión</span>
                  <span className="ml-auto flex items-center gap-1 font-mono text-[11px] font-bold text-slate-450">
                    <CircleDot size={9} className="text-emerald-500" />
                    {r.hora}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="flex items-center gap-2 text-xs text-slate-450">
        <Truck size={14} />
        <span>Cada registro suma al avance del turno correspondiente (Turno A/B).</span>
      </div>
    </div>
  );
}
