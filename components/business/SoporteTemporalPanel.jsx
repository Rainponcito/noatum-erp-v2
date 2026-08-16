import React, { useCallback, useEffect, useState } from 'react';
import { Check, X, Hourglass, Send, RefreshCw, UserPlus } from 'lucide-react';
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
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Acceso temporal tipo Soporte: aprobá lo que te pidan, o dáselo directo a alguien sin que lo pida.
        </p>
        <Button type="button" variant="ghost" size="sm" icon={RefreshCw} onClick={cargar} loading={loading}>Actualizar</Button>
      </div>

      {/* Otorgar directo */}
      <div className="rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <UserPlus size={16} className="text-blue-500" />
          <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-300">Otorgar directo</h4>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <select
              value={otorgarUsername}
              onChange={(e) => setOtorgarUsername(e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold text-slate-705 dark:text-slate-200 outline-none cursor-pointer focus:ring-1 focus:ring-blue-500/50"
            >
              <option value="">Elegir usuario…</option>
              {candidatos.map((u) => (
                <option key={u.username} value={u.username}>{u.name || u.username} (@{u.username})</option>
              ))}
            </select>
          </div>
          <div className="w-28">
            <TextInput type="number" min={1} max={1440} value={otorgarMinutos} onChange={(e) => setOtorgarMinutos(Number(e.target.value))} />
          </div>
          <Button type="button" variant="primary" size="sm" icon={Send} loading={otorgando} disabled={!otorgarUsername} onClick={handleOtorgarDirecto}>
            Otorgar
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DURACIONES.map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => setOtorgarMinutos(d.value)}
              className={`rounded-full border px-2.5 py-1 text-[10px] font-bold cursor-pointer transition-colors ${otorgarMinutos === d.value ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'border-slate-250 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900'}`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Solicitudes pendientes */}
      <div className="space-y-2">
        <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-300 flex items-center gap-2">
          <Send size={14} className="text-blue-500" /> Solicitudes pendientes {pendientes.length > 0 && <span className="rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300 px-1.5 py-0.5 text-[10px]">{pendientes.length}</span>}
        </h4>
        {pendientes.length === 0 ? (
          <p className="text-xs text-slate-450 dark:text-slate-550 px-1">Sin solicitudes pendientes.</p>
        ) : (
          pendientes.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3">
              <div className="min-w-[140px] flex-1">
                <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">@{s.username}</p>
                {s.motivo && <p className="text-xs text-slate-500 dark:text-slate-400 italic">"{s.motivo}"</p>}
              </div>
              <div className="w-24">
                <TextInput type="number" min={1} max={1440} value={minutosPorId[s.id] ?? 60} onChange={(e) => setMinutosPorId((prev) => ({ ...prev, [s.id]: Number(e.target.value) }))} />
              </div>
              <Button type="button" variant="confirm" size="sm" icon={Check} loading={busyId === s.id} onClick={() => handleAprobar(s)}>Aprobar</Button>
              <Button type="button" variant="danger" size="sm" icon={X} loading={busyId === s.id} onClick={() => handleRechazar(s)}>Rechazar</Button>
            </div>
          ))
        )}
      </div>

      {/* Accesos activos */}
      <div className="space-y-2">
        <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-300 flex items-center gap-2">
          <Hourglass size={14} className="text-amber-500" /> Accesos activos {activos.length > 0 && <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 px-1.5 py-0.5 text-[10px]">{activos.length}</span>}
        </h4>
        {activos.length === 0 ? (
          <p className="text-xs text-slate-450 dark:text-slate-550 px-1">Nadie tiene acceso temporal activo ahora.</p>
        ) : (
          activos.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/30 bg-amber-50/60 dark:bg-amber-950/15 p-3">
              <div className="min-w-[140px] flex-1">
                <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">@{g.username}</p>
                <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold">Vence en {formatRestante(g.expira_en)} · otorgado por {g.resuelto_por}</p>
              </div>
              <Button type="button" variant="danger" size="sm" icon={X} loading={busyId === g.id} onClick={() => handleRevocar(g)}>Revocar</Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
