'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Lock, Eye, EyeOff, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('El enlace no es válido: falta el token de restablecimiento.');
    }
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading || !token) return;
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo restablecer la contraseña.');
      }
      setDone(true);
      setTimeout(() => router.push('/'), 2500);
    } catch (err) {
      setError(err.message || 'Ocurrió un error inesperado.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#f3f7fa] p-6">
      <div className="w-full max-w-[440px] rounded-[20px] border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-[22px] font-semibold text-[#0f172a] mb-1.5">Restablecer contraseña</h1>
        <p className="text-[14px] text-slate-500 leading-relaxed mb-6">
          Ingresa tu nueva contraseña para continuar.
        </p>

        {done ? (
          <div className="text-center py-2">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
              <CheckCircle2 size={24} strokeWidth={1.75} />
            </div>
            <p className="text-[14px] text-slate-600 leading-relaxed">
              Contraseña actualizada. Redirigiendo al inicio de sesión…
            </p>
          </div>
        ) : (
          <>
            {error && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-[12px] text-red-500 font-semibold">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="group relative">
                <Lock size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#005495]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  autoFocus
                  placeholder="Nueva contraseña"
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-[52px] w-full rounded-xl border border-[#cbd5e1] bg-white pl-11 pr-12 text-[15px] text-slate-900 outline-none transition-all focus:border-[#005495] focus:ring-1 focus:ring-[#005495]/20 placeholder:text-slate-400"
                  disabled={!token}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1.5 rounded cursor-pointer"
                >
                  {showPassword ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
                </button>
              </div>

              <div className="group relative">
                <Lock size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#005495]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirm}
                  placeholder="Confirmar contraseña"
                  onChange={(e) => setConfirm(e.target.value)}
                  className="h-[52px] w-full rounded-xl border border-[#cbd5e1] bg-white pl-11 pr-4 text-[15px] text-slate-900 outline-none transition-all focus:border-[#005495] focus:ring-1 focus:ring-[#005495]/20 placeholder:text-slate-400"
                  disabled={!token}
                />
              </div>

              <button
                type="submit"
                disabled={loading || !token}
                className="w-full h-[52px] rounded-xl bg-[#005495] hover:bg-[#00477f] text-[15px] font-semibold text-white shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="size-[18px] animate-spin" /> : <span>Restablecer contraseña</span>}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
