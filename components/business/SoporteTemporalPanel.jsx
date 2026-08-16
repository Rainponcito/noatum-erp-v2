import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, X, Hourglass, Send, RefreshCw, UserPlus, Inbox } from 'lucide-react';
import Button from '@/components/ui/Button';
import TextInput from '@/components/ui/TextInput';
import { ROLES } from '@/lib/permissions';
import { soporteTemporalService } from '@/lib/services/soporteTemporalService';

const DURACIONES = [
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '1 h', value: 60 },
  { label: '2 h', value: 120 },
  { label: '4 h', value: 240 },
  { label: '8 h', value: 480 },
];

function formatRestante(expiraEnIso) {
  const ms = new Date(expiraEnIso).getTime() - Date.now();
  if (ms <= 0) return 'vencido';
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `${totalMin} min`;
  return `${Math.floor(totalMin / 60)}h ${totalMin % 60}min`;
}

function initialsOf(text) {
  return String(text || '?').trim().slice(0, 1).toUpperCase();
}

// Círculo de iniciales tipo iOS/Google Fotos — reemplaza el "@usuario"
// suelto por algo con más peso visual, mismo criterio que el avatar de
// PerfilView.jsx (iniciales cuando no hay foto).
function Avatar({ label, tone = 'blue' }) {
  const tones = {
    blue: 'from-blue-400/25 to-blue-500/10 text-blue-600 dark:text-blue-300 ring-blue-500/20',
    amber: 'from-amber-400/25 to-amber-500/10 text-amber-600 dark:text-amber-300 ring-amber-500/20',
  };
  return (
    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${tones[tone]} text-sm font-black ring-1 ring-inset`}>
      {initialsOf(label)}
    </div>
  );
}

// Panel exclusivo de Soporte (ver AdminView.jsx: la pestaña que renderiza
// esto solo aparece si baseRole === SOPORTE — el rol REAL, un acceso
// temporal no debe poder administrar otros accesos temporales) para
// aprobar/rechazar solicitudes de acceso temporal y ver/revocar los que
// ya están activos, además de otorgar acceso directo sin que nadie lo
// haya pedido.
export default function SoporteTemporalPanel({ usersList = [], showToast }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [minutosPorId, setMinutosPorId] = useState({});
  const [otorgarUsername, setOtorgarUsername] = useState('');
  const [otorgarMinutos, setOtorgarMinutos] = useState(60);
  const [otorgando, setOtorgando] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const { items: data } = await soporteTemporalService.listar();
      setItems(data || []);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { cargar(); }, [cargar]);

  const pendientes = items.filter((i) => i.estado === 'SOLICITADO');
  const activos = items.filter((i) => i.estado === 'ACTIVO');
  const candidatos = usersList.filter((u) => u.role !== ROLES.SOPORTE);

  const handleAprobar = async (solicitud) => {
    const minutos = minutosPorId[solicitud.id] || 60;
    setBusyId(solicitud.id);
    try {
      await soporteTemporalService.otorgar(solicitud.username, minutos);
      showToast?.(`Acceso otorgado a ${solicitud.username} por ${minutos} min.`);
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRechazar = async (solicitud) => {
    setBusyId(solicitud.id);
    try {
      await soporteTemporalService.rechazar(solicitud.id);
      showToast?.('Solicitud rechazada.');
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevocar = async (grant) => {
    setBusyId(grant.id);
    try {
      await soporteTemporalService.revocar(grant.id);
      showToast?.('Acceso revocado.');
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleOtorgarDirecto = async () => {
    if (!otorgarUsername) return;
    setOtorgando(true);
    try {
      await soporteTemporalService.otorgar(otorgarUsername, otorgarMinutos);
      showToast?.(`Acceso otorgado a ${otorgarUsername} por ${otorgarMinutos} min.`);
      setOtorgarUsername('');
      await cargar();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setOtorgando(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Aprueba lo que te pidan, o dáselo directo a alguien sin que lo pida.
        </p>
        <Button type="button" variant="ghost" size="sm" icon={RefreshCw} onClick={cargar} loading={loading}>Actualizar</Button>
      </div>

      {/* Otorgar directo */}
      <div className="rounded-3xl border border-slate-200/70 dark:border-slate-800/70 bg-white dark:bg-slate-900/80 p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-400/20 to-blue-500/10 ring-1 ring-inset ring-blue-500/20">
            <UserPlus size={15} className="text-blue-600 dark:text-blue-400" />
          </div>
          <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Otorgar directo</h4>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <select
              value={otorgarUsername}
              onChange={(e) => setOtorgarUsername(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-bold text-slate-705 dark:text-slate-200 outline-none cursor-pointer transition-colors focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="">Elegir usuario…</option>
              {candidatos.map((u) => (
                <option key={u.username} value={u.username}>{u.name || u.username} (@{u.username})</option>
              ))}
            </select>
          </div>
          <div className="w-24">
            <TextInput type="number" min={1} max={1440} value={otorgarMinutos} onChange={(e) => setOtorgarMinutos(Number(e.target.value))} />
          </div>
          <Button type="button" variant="primary" size="sm" icon={Send} loading={otorgando} disabled={!otorgarUsername} onClick={handleOtorgarDirecto}>
            Otorgar
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DURACIONES.map((d) => {
            const active = otorgarMinutos === d.value;
            return (
              <button
                key={d.value}
                type="button"
                onClick={() => setOtorgarMinutos(d.value)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-bold cursor-pointer transition-all ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25'
                    : 'bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Solicitudes pendientes */}
      <div className="space-y-2.5">
        <h4 className="flex items-center gap-2 text-sm font-extrabold text-slate-800 dark:text-slate-100">
          <Send size={15} className="text-blue-500" /> Solicitudes pendientes
          {pendientes.length > 0 && <span className="rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300 px-2 py-0.5 text-[10px]">{pendientes.length}</span>}
        </h4>
        {pendientes.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-slate-250 dark:border-slate-800 px-4 py-5 text-xs font-semibold text-slate-450 dark:text-slate-550">
            <Inbox size={16} className="text-slate-350 dark:text-slate-600" /> Sin solicitudes pendientes.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {pendientes.map((s) => (
              <motion.div
                key={s.id}
                layout
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/70 dark:border-slate-800/70 bg-white dark:bg-slate-900/70 p-3.5 shadow-sm"
              >
                <Avatar label={s.username} tone="blue" />
                <div className="min-w-[140px] flex-1">
                  <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">@{s.username}</p>
                  {s.motivo && <p className="text-xs text-slate-500 dark:text-slate-400 italic">"{s.motivo}"</p>}
                </div>
                <div className="w-24">
                  <TextInput type="number" min={1} max={1440} value={minutosPorId[s.id] ?? 60} onChange={(e) => setMinutosPorId((prev) => ({ ...prev, [s.id]: Number(e.target.value) }))} />
                </div>
                <Button type="button" variant="confirm" size="sm" icon={Check} loading={busyId === s.id} onClick={() => handleAprobar(s)}>Aprobar</Button>
                <Button type="button" variant="danger" size="sm" icon={X} loading={busyId === s.id} onClick={() => handleRechazar(s)}>Rechazar</Button>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>

      {/* Accesos activos */}
      <div className="space-y-2.5">
        <h4 className="flex items-center gap-2 text-sm font-extrabold text-slate-800 dark:text-slate-100">
          <Hourglass size={15} className="text-amber-500" /> Accesos activos
          {activos.length > 0 && <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 px-2 py-0.5 text-[10px]">{activos.length}</span>}
        </h4>
        {activos.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-slate-250 dark:border-slate-800 px-4 py-5 text-xs font-semibold text-slate-450 dark:text-slate-550">
            <Hourglass size={16} className="text-slate-350 dark:text-slate-600" /> Nadie tiene acceso temporal activo ahora.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {activos.map((g) => (
              <motion.div
                key={g.id}
                layout
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-50/60 dark:bg-amber-950/15 p-3.5 shadow-sm"
              >
                <Avatar label={g.username} tone="amber" />
                <div className="min-w-[140px] flex-1">
                  <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">@{g.username}</p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold">Vence en {formatRestante(g.expira_en)} · otorgado por {g.resuelto_por}</p>
                </div>
                <Button type="button" variant="danger" size="sm" icon={X} loading={busyId === g.id} onClick={() => handleRevocar(g)}>Revocar</Button>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
