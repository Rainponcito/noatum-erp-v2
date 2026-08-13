"use client"

import React, { useState, useEffect } from "react"
import { X, Mail, Loader2, CheckCircle2 } from "lucide-react"
import { cn } from "@/lib/utils"

type ForgotPasswordModalProps = {
  open: boolean
  theme: "light" | "dark"
  onClose: () => void
}

export function ForgotPasswordModal({ open, theme, onClose }: ForgotPasswordModalProps) {
  const [identifier, setIdentifier] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (open) {
      setIdentifier("")
      setError("")
      setSent(false)
      setLoading(false)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (loading) return
    if (!identifier.trim()) {
      setError("Ingresa tu usuario o correo electrónico.")
      return
    }
    setError("")
    setLoading(true)
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim() }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "No se pudo procesar la solicitud.")
      }
      setSent(true)
    } catch (err: any) {
      setError(err.message || "Ocurrió un error inesperado.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={cn(
          "w-full max-w-[440px] rounded-[20px] border p-8 shadow-2xl relative",
          theme === "dark" ? "bg-[#0b1320] border-white/10" : "bg-white border-slate-200"
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className={cn(
            "absolute top-5 right-5 p-1.5 rounded-lg transition-colors cursor-pointer",
            theme === "dark" ? "text-slate-400 hover:bg-white/5 hover:text-white" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          )}
        >
          <X size={18} />
        </button>

        {sent ? (
          <div className="text-center py-2">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
              <CheckCircle2 size={24} strokeWidth={1.75} />
            </div>
            <h3 className={cn("text-[18px] font-semibold mb-2", theme === "dark" ? "text-white" : "text-[#0f172a]")}>
              Revisa tu correo
            </h3>
            <p className={cn("text-[14px] leading-relaxed", theme === "dark" ? "text-slate-400" : "text-slate-500")}>
              Si el usuario existe, se enviaron instrucciones para restablecer la contraseña.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 h-11 w-full rounded-xl bg-[#005495] hover:bg-[#00477f] text-[14px] font-semibold text-white transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        ) : (
          <>
            <h3 className={cn("text-[20px] font-semibold mb-1.5", theme === "dark" ? "text-white" : "text-[#0f172a]")}>
              ¿Olvidaste tu contraseña?
            </h3>
            <p className={cn("text-[14px] leading-relaxed mb-6", theme === "dark" ? "text-slate-400" : "text-slate-500")}>
              Ingresa tu usuario o correo electrónico y te enviaremos instrucciones para restablecerla.
            </p>

            {error && (
              <div className={cn(
                "mb-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-[12px] font-semibold",
                theme === "dark" ? "text-red-400" : "text-red-500"
              )}>
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="group relative">
                <Mail size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#005495]" />
                <input
                  type="text"
                  value={identifier}
                  autoFocus
                  placeholder="Usuario o correo electrónico"
                  onChange={(e) => setIdentifier(e.target.value)}
                  className={cn(
                    "h-[52px] w-full rounded-xl border pl-11 pr-4 text-[15px] outline-none transition-all",
                    theme === "dark"
                      ? "border-white/10 bg-[#0e1828] text-white focus:border-[#005495] focus:ring-1 focus:ring-[#005495]/20 placeholder:text-slate-600"
                      : "border-[#cbd5e1] bg-white text-slate-900 focus:border-[#005495] focus:ring-1 focus:ring-[#005495]/20 placeholder:text-slate-400"
                  )}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-[52px] rounded-xl bg-[#005495] hover:bg-[#00477f] text-[15px] font-semibold text-white shadow-sm transition-all disabled:cursor-wait disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="size-[18px] animate-spin" /> : <span>Enviar instrucciones</span>}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
