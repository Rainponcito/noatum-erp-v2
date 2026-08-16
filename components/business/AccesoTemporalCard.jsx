import React, { useState } from 'react';
import { KeyRound, Hourglass, Send, Loader2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import TextArea from '@/components/ui/TextArea';
import { ROLES } from '@/lib/permissions';
import { soporteTemporalService } from '@/lib/services/soporteTemporalService';

function formatRestante(expiraEnIso) {
  const ms = new Date(expiraEnIso).getTime() - Date.now();
  if (ms <= 0) return 'vence en instantes';
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `vence en ${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `vence en ${h}h ${m}min`;
}

// Acceso temporal tipo Soporte, a pedido de un usuario: cualquiera puede
// pedirlo, Soporte decide si lo otorga y por cuánto tiempo (ver
// AdminView.jsx para el panel donde Soporte aprueba). Esta tarjeta cubre
// las tres situaciones de la persona que NO es Soporte: nunca lo pidió
// (botón para pedirlo), lo pidió y está esperando, o ya lo tiene activo
// (cuenta regresiva). Se apoya en el polling que ya hace useAuth.js cada
// 5s para "refrescarse" sola sin lógica propia de countdown en vivo.
export default function AccesoTemporalCard({ user, showToast }) {
  const [motivo, setMotivo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [enviada, setEnviada] = useState(false);

  if (!user || user.baseRole === ROLES.SOPORTE) return null;

  const handleSolicitar = async () => {
    setSubmitting(true);
    try {
      await soporteTemporalService.solicitar(motivo.trim() || undefined);
      setEnviada(true);
      showToast?.('Solicitud enviada — Soporte ya recibió el aviso.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (user.tempGrant) {
    return (
      <div className="flex items-center gap-3.5 rounded-3xl border border-amber-400/25 bg-amber-50/80 dark:bg-amber-950/15 p-4 shadow-sm">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/25 to-amber-500/10 ring-1 ring-inset ring-amber-500/25">
          <Hourglass size={19} className="text-amber-600 dark:text-amber-400" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-amber-800 dark:text-amber-300">Acceso Soporte temporal activo</p>
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">{formatRestante(user.tempGrant.expiraEn)} — vuelves a tu rol normal solo, no hace falta hacer nada.</p>
        </div>
      </div>
    );
  }

  if (user.tempGrantPendiente || enviada) {
    return (
      <div className="flex items-center gap-3.5 rounded-3xl border border-blue-400/25 bg-blue-50/80 dark:bg-blue-950/15 p-4 shadow-sm">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-400/25 to-blue-500/10 ring-1 ring-inset ring-blue-500/25">
          <Send size={18} className="text-blue-600 dark:text-blue-400" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-blue-800 dark:text-blue-300">Solicitud de acceso Soporte pendiente</p>
          <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">Ya le avisamos a Soporte — espera su aprobación.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-slate-200/70 dark:border-slate-800/70 bg-white dark:bg-slate-900/80 p-5 shadow-sm space-y-3.5">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-400/15 to-slate-500/5 dark:from-slate-600/20 dark:to-slate-700/10 ring-1 ring-inset ring-slate-400/20 dark:ring-slate-600/25">
          <KeyRound size={16} className="text-slate-500 dark:text-slate-400" />
        </div>
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Acceso temporal de Soporte</h3>
      </div>
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        Si necesitas por un rato el acceso total de Soporte (ej. para corregir algo puntual), pídeselo — decide si te lo da y por cuánto tiempo.
      </p>
      <TextArea
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        placeholder="Motivo (opcional)"
        rows={2}
      />
      <Button type="button" variant="secondary" size="sm" icon={submitting ? Loader2 : Send} loading={submitting} onClick={handleSolicitar}>
        Pedir acceso temporal
      </Button>
    </div>
  );
}
