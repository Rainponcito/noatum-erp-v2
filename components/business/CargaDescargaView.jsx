import React, { useEffect, useState } from 'react';
import { PackagePlus, PackageMinus, Truck, Clock, CircleDot } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { cargaDescargaService } from '@/lib/services/cargaDescargaService';
import { actividadService } from '@/lib/services/actividadService';
import { nowChile } from '@/lib/helpers';

const TURNOS = { A: { label: 'Turno A', dot: 'bg-amber-500' }, B: { label: 'Turno B', dot: 'bg-indigo-500' } };

function estadoTexto(estado) {
  if (!estado) return '';
  return estado.enTurno ? `en turno · día ${estado.dia}/${estado.deDias}` : 'descansando';
}

// Registro suelto de carga/descarga de camión para operadores de grúa
// horquilla/telescópica — un botón, sin ligarlo a un despacho/recepción
// puntual (esos ya tienen su propio flujo). Solo cuenta volumen de
// trabajo físico para el avance por turno (ver RankingView.jsx).
export default function CargaDescargaView({ showToast }) {
  const [resumen, setResumen] = useState(null);
  const [loadingResumen, setLoadingResumen] = useState(true);
  const [registrando, setRegistrando] = useState(null); // 'carga' | 'descarga' | null
  const [turno, setTurno] = useState(null);
  const [reciente, setReciente] = useState([]); // solo lo registrado en esta sesión, para dar feedback visual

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

  useEffect(() => {
    cargarResumen();
    actividadService.getTurnoActual().then(setTurno).catch(() => {});
  }, []);

  const registrar = async (tipo) => {
    if (registrando) return;
    setRegistrando(tipo);
    try {
      await cargaDescargaService.registrar(tipo);
      setResumen((r) => ({ ...(r || { carga: 0, descarga: 0 }), [tipo]: (r?.[tipo] || 0) + 1 }));
      setReciente((prev) => [{ tipo, hora: nowChile().hora.slice(0, 5) }, ...prev].slice(0, 6));
      showToast?.(tipo === 'carga' ? 'Carga de camión registrada.' : 'Descarga de camión registrada.', 'success');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setRegistrando(null);
    }
  };

  return (
    <div className="space-y-5 font-sans animate-fade-in w-full max-w-2xl">
      <PageHeader
        eyebrow="Grúa horquilla / telescópica"
        title="Carga y Descarga de Camión"
        subtitle="Tocá el botón apenas termines — queda registrado al instante, sin formularios."
        actions={turno && (
          <div className="flex items-center gap-3 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-[11px] font-bold shadow-sm">
            {(['A', 'B']).map((k) => (
              <span key={k} className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className={`h-1.5 w-1.5 rounded-full ${TURNOS[k].dot}`} />
                {TURNOS[k].label} <span className="text-slate-400 dark:text-slate-500 font-semibold normal-case">{estadoTexto(turno[k])}</span>
              </span>
            ))}
          </div>
        )}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card
          padding="p-6 sm:p-7"
          rounded="rounded-2xl"
          className="relative flex flex-col items-center gap-3.5 overflow-hidden border-rose-200 bg-gradient-to-b from-rose-50/70 to-white text-center dark:border-rose-900/40 dark:from-rose-950/20 dark:to-slate-900"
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
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-450">Registradas hoy</p>
          </div>
        </Card>

        <Card
          padding="p-6 sm:p-7"
          rounded="rounded-2xl"
          className="relative flex flex-col items-center gap-3.5 overflow-hidden border-emerald-200 bg-gradient-to-b from-emerald-50/70 to-white text-center dark:border-emerald-900/40 dark:from-emerald-950/20 dark:to-slate-900"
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
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-450">Registradas hoy</p>
          </div>
        </Card>
      </div>

      <Card padding="p-5" rounded="rounded-2xl" shadow="shadow-none" className="border-slate-200 dark:border-slate-800">
        <p className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-450">
          <Clock size={13} /> Actividad de esta sesión
        </p>
        {reciente.length === 0 ? (
          <EmptyState icon={Truck} title="Todavía nada registrado en esta sesión" subtitle="Cada carga/descarga que registres va a aparecer acá al instante." />
        ) : (
          <div className="space-y-2">
            {reciente.map((r, i) => (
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

      <div className="flex items-center gap-2 text-xs text-slate-450">
        <Truck size={14} />
        <span>Cada registro suma al avance del turno correspondiente (Turno A/B).</span>
      </div>
    </div>
  );
}
