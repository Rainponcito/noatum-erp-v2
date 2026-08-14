import React, { useEffect, useState } from 'react';
import { PackagePlus, PackageMinus, Truck } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import { cargaDescargaService } from '@/lib/services/cargaDescargaService';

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

  const registrar = async (tipo) => {
    if (registrando) return;
    setRegistrando(tipo);
    try {
      await cargaDescargaService.registrar(tipo);
      setResumen((r) => ({ ...(r || { carga: 0, descarga: 0 }), [tipo]: (r?.[tipo] || 0) + 1 }));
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
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card padding="p-6" rounded="rounded-2xl" shadow="shadow-none" className="flex flex-col items-center text-center gap-3 border-rose-200 dark:border-rose-900/40">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500 border border-rose-500/20">
            <PackageMinus size={28} />
          </div>
          <div>
            <p className="text-sm font-extrabold text-slate-800 dark:text-slate-200">Carga de camión</p>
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
          <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
            {loadingResumen ? '—' : resumen?.carga ?? 0}
            <span className="ml-1 text-[10px] font-bold uppercase tracking-wide text-slate-450">hoy</span>
          </p>
        </Card>

        <Card padding="p-6" rounded="rounded-2xl" shadow="shadow-none" className="flex flex-col items-center text-center gap-3 border-emerald-200 dark:border-emerald-900/40">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
            <PackagePlus size={28} />
          </div>
          <div>
            <p className="text-sm font-extrabold text-slate-800 dark:text-slate-200">Descarga de camión</p>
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
          <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
            {loadingResumen ? '—' : resumen?.descarga ?? 0}
            <span className="ml-1 text-[10px] font-bold uppercase tracking-wide text-slate-450">hoy</span>
          </p>
        </Card>
      </div>

      <div className="flex items-center gap-2 text-xs text-slate-450">
        <Truck size={14} />
        <span>Cada registro suma al avance del turno correspondiente (Turno A/B).</span>
      </div>
    </div>
  );
}
