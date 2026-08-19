"use client"

import React, { useState, useRef, useEffect, useCallback } from "react"
import { Mail, Loader2, ArrowLeft } from "lucide-react"
import { cn } from "@/lib/utils"

type OtpStepProps = {
  emailMasked: string
  theme: "light" | "dark"
  onVerify: (codigo: string) => Promise<void>
  onResend: () => Promise<void>
  onBack: () => void
}

const LARGO_CODIGO = 4
const REENVIO_COOLDOWN_S = 30

// Paso 2 del login (contraseña ya verificada) — código de 4 dígitos
// mandado por correo. Vive DENTRO del mismo panel del login (no un
// modal aparte): visualmente es la continuación natural del mismo
// formulario, con el mismo fondo/tipografía/paleta que
// noatum-spline-login.tsx, no una pantalla genérica pegada encima.
export function OtpStep({ emailMasked, theme, onVerify, onResend, onBack }: OtpStepProps) {
  const [digitos, setDigitos] = useState<string[]>(Array(LARGO_CODIGO).fill(""))
  const [verificando, setVerificando] = useState(false)
  const [reenviando, setReenviando] = useState(false)
  const [error, setError] = useState("")
  const [shake, setShake] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const inputsRef = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    inputsRef.current[0]?.focus()
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const intentarVerificar = useCallback(async (codigo: string) => {
    if (codigo.length !== LARGO_CODIGO || verificando) return
    setError("")
    setVerificando(true)
    try {
      await onVerify(codigo)
      // Si onVerify resuelve sin lanzar, el llamador ya se encarga de
      // navegar fuera del login — no hace falta tocar más estado acá.
    } catch (err: any) {
      setError(err.message || "Código incorrecto.")
      setDigitos(Array(LARGO_CODIGO).fill(""))
      setShake(true)
      window.setTimeout(() => setShake(false), 400)
      inputsRef.current[0]?.focus()
    } finally {
      setVerificando(false)
    }
  }, [onVerify, verificando])

  const setDigito = (idx: number, valor: string) => {
    const limpio = valor.replace(/\D/g, "").slice(-1)
    setDigitos((prev) => {
      const next = [...prev]
      next[idx] = limpio
      if (limpio && idx < LARGO_CODIGO - 1) inputsRef.current[idx + 1]?.focus()
      const completo = next.join("")
      if (completo.length === LARGO_CODIGO) intentarVerificar(completo)
      return next
    })
  }

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digitos[idx] && idx > 0) {
      inputsRef.current[idx - 1]?.focus()
    }
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const texto = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, LARGO_CODIGO)
    if (!texto) return
    e.preventDefault()
    const next = Array(LARGO_CODIGO).fill("")
    for (let i = 0; i < texto.length; i++) next[i] = texto[i]
    setDigitos(next)
    if (texto.length === LARGO_CODIGO) intentarVerificar(texto)
    else inputsRef.current[texto.length]?.focus()
  }

  const handleResend = async () => {
    if (cooldown > 0 || reenviando) return
    setError("")
    setReenviando(true)
    try {
      await onResend()
      setCooldown(REENVIO_COOLDOWN_S)
      setDigitos(Array(LARGO_CODIGO).fill(""))
      inputsRef.current[0]?.focus()
    } catch (err: any) {
      setError(err.message || "No se pudo reenviar el código.")
    } finally {
      setReenviando(false)
    }
  }

  return (
    <div className="animate-fadeIn">
      <button
        type="button"
        onClick={onBack}
        className={cn(
          "mb-4 sm:mb-6 inline-flex items-center gap-1.5 text-[13px] font-semibold transition-all active:opacity-60",
          theme === "dark" ? "text-slate-400 hover:text-white" : "text-slate-500 hover:text-slate-800"
        )}
      >
        <ArrowLeft size={15} strokeWidth={2} />
        Volver
      </button>

      <div className="mb-5 sm:mb-8">
        <div className={cn(
          "mb-3 sm:mb-4 inline-flex items-center justify-center size-10 sm:size-12 rounded-2xl",
          theme === "dark" ? "bg-emerald-500/10 text-emerald-400" : "bg-emerald-50 text-emerald-600"
        )}>
          <Mail size={20} strokeWidth={1.75} />
        </div>
        <h1 className={cn("text-[24px] sm:text-[28px] font-semibold tracking-tight leading-tight", theme === "dark" ? "text-white" : "text-[#0f172a]")}>
          Verifica tu identidad
        </h1>
        <p className={cn("mt-2 sm:mt-3 text-[14px] sm:text-[15px] leading-relaxed", theme === "dark" ? "text-slate-400" : "text-slate-500")}>
          Te mandamos un código de 4 dígitos por correo a{" "}
          <span className={cn("font-semibold", theme === "dark" ? "text-slate-200" : "text-slate-700")}>{emailMasked}</span>.
        </p>
      </div>

      {error && (
        <div className={cn(
          "mb-6 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-[12px] leading-relaxed font-semibold flex items-center gap-2.5",
          theme === "dark" ? "text-red-400" : "text-red-500"
        )}>
          <div className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* autoComplete="one-time-code" en el primer casillero (antes) hacía
          que algunos navegadores Android le metieran su propio chrome
          nativo de "código por SMS" encima, pisando el borde/fondo
          personalizados — el input funcionaba igual, pero se veía sin
          casillero. El código llega por correo, no por SMS, así que ese
          atributo no aportaba autocompletado real y era solo riesgo. */}
      <div className={cn("flex items-center justify-center gap-3 sm:gap-4 mb-5 sm:mb-8", shake && "otp-shake")} onPaste={handlePaste}>
        {digitos.map((d, i) => (
          <div
            key={i}
            className="relative size-14 sm:size-16 otp-slot-in"
            style={{
              // Entrada "en órbita": cada casillero llega desde un ángulo
              // distinto (los de la punta rotan más) y con un pequeño
              // desfase entre uno y otro, en vez de aparecer los 4 juntos.
              "--otp-rot": `${(i - (LARGO_CODIGO - 1) / 2) * -26}deg`,
              "--otp-delay": `${i * 55}ms`,
            } as React.CSSProperties}
          >
            <input
              ref={(el) => { inputsRef.current[i] = el }}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={1}
              value={d}
              disabled={verificando}
              onChange={(e) => setDigito(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              className={cn(
                "relative z-10 size-14 sm:size-16 rounded-2xl border text-center text-[22px] sm:text-[26px] font-bold outline-none transition-all appearance-none disabled:opacity-60",
                theme === "dark" ? "bg-white/[0.04] text-white" : "bg-transparent text-slate-900",
                // Antes acá había focus:border-transparent: el casillero
                // vacío recién enfocado (el primero, foco automático al
                // entrar) se quedaba SIN borde — el trazo SVG de abajo solo
                // se dibuja cuando ya hay un dígito, así que mientras tanto
                // no había nada marcando el contorno. Ahora el foco resalta
                // el borde en vez de esconderlo.
                shake
                  ? "border-red-500/70"
                  : theme === "dark"
                    ? "border-white/25 focus:border-sky-400/70"
                    : "border-[#cbd5e1] focus:border-[#005495]/70"
              )}
            />
            {/* Marco animado: se "dibuja" solo cuando el casillero tiene un
                dígito, en vez de solo cambiar de color de golpe. */}
            {d && (
              <svg className="pointer-events-none absolute inset-0 z-20 size-14 sm:size-16" viewBox="0 0 64 64">
                <rect
                  x="1.5" y="1.5" width="61" height="61" rx="14"
                  pathLength={100}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="otp-trace"
                />
              </svg>
            )}
          </div>
        ))}
      </div>

      {verificando && (
        <div className={cn("flex items-center justify-center gap-2 text-[13px] font-semibold mb-6", theme === "dark" ? "text-slate-400" : "text-slate-500")}>
          <Loader2 size={16} className="animate-spin" />
          Verificando…
        </div>
      )}

      <div className="text-center">
        <button
          type="button"
          onClick={handleResend}
          disabled={cooldown > 0 || reenviando}
          className={cn(
            "text-[13px] font-semibold transition-all active:opacity-60 disabled:cursor-not-allowed disabled:active:opacity-100",
            theme === "dark" ? "text-sky-400 hover:text-sky-300 disabled:text-slate-600" : "text-[#005495] hover:text-[#003d70] disabled:text-slate-400"
          )}
        >
          {reenviando ? "Reenviando…" : cooldown > 0 ? `Reenviar código (${cooldown}s)` : "¿No te llegó? Reenviar código"}
        </button>
      </div>
    </div>
  )
}
