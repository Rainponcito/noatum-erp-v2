'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Loader2, LogIn } from 'lucide-react';
import AvatarImg from '@/components/ui/AvatarImg';

// Lista de cuentas usadas recientemente en este dispositivo, para
// mostrar inline dentro del mismo menú desplegable de usuario (Sidebar
// en PC, Header en mobile) — sin navegar a otra pantalla. Reutiliza los
// mismos endpoints que la sección "Cambiar de usuario" de Perfil.
export default function UserSwitcherList({ onSwitched, onLogout }) {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [switchingUsername, setSwitchingUsername] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/known-accounts');
        const data = await res.json();
        if (!cancelled && res.ok) setAccounts(data.accounts || []);
      } catch {
        // Sin conexión: simplemente no se muestra nada, no es un error
        // que deba interrumpir el resto del menú.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleClick = useCallback(async (account) => {
    setSwitchingUsername(account.username);
    try {
      if (account.canSwitchInstantly) {
        const res = await fetch('/api/auth/switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: account.username }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.requiresPassword) {
            localStorage.setItem('noatum_pending_switch_username', account.username);
            await onLogout?.();
            return;
          }
          throw new Error(data.error || 'No se pudo cambiar de usuario.');
        }
        onSwitched?.(data.user);
      } else {
        localStorage.setItem('noatum_pending_switch_username', account.username);
        await onLogout?.();
      }
    } catch {
      setSwitchingUsername(null);
    }
  }, [onLogout, onSwitched]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-3">
        <Loader2 size={16} className="animate-spin text-slate-400" />
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <p className="px-2.5 py-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        No hay otras cuentas usadas en este dispositivo todavía.
      </p>
    );
  }

  return (
    <div className="space-y-1">
      {accounts.map((account) => {
        const isSwitching = switchingUsername === account.username;
        return (
          <button
            key={account.username}
            type="button"
            onClick={() => handleClick(account)}
            disabled={isSwitching}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-60"
          >
            <AvatarImg
              src={account.avatar}
              alt={account.name}
              className="h-7 w-7 rounded-full object-cover shrink-0"
              fallback={
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blue-100 dark:bg-blue-900/60 text-[10px] font-black text-blue-700 dark:text-blue-300">
                  {String(account.name || 'U').slice(0, 1).toUpperCase()}
                </span>
              }
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{account.name}</p>
              <p className="truncate text-[9px] font-mono text-slate-500 dark:text-slate-400">@{account.username}</p>
            </div>
            {isSwitching ? (
              <Loader2 size={13} className="animate-spin text-slate-400 shrink-0" />
            ) : !account.canSwitchInstantly ? (
              <LogIn size={13} className="text-slate-400 shrink-0" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
