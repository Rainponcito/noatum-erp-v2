"use client"

import React, { useState, useCallback, useEffect } from "react"
import {
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  LogIn,
  Loader2,
  Sun,
  Moon,
  Gauge,
  Activity,
  BarChart3,
  UserRound,
  UserPlus,
  Mail,
  Check
} from "lucide-react"

import { cn } from "@/lib/utils"
import { ForgotPasswordModal } from "./forgot-password-modal"
import { OtpStep } from "./OtpStep"
import { EstadoBodegaPanel } from "./EstadoBodegaPanel"
import { authService } from "@/lib/services/authService"

type Franja = "amanecer" | "dia" | "atardecer" | "noche"

// Degradado de fondo del panel izquierdo según la hora real en Chile —
// el mismo panel se ve distinto si alguien entra a las 7am que a las
// 11pm, en vez de mostrar siempre el mismo azul de noche fijo. Todos los
// tonos se mantienen oscuros y cierran en el mismo negro-azulado
// (#040e1c, donde se funde con la foto de la bodega) para no perder el
// aire corporativo — solo cambia el tono de arriba.
const FRANJA_GRADIENT: Record<Franja, string> = {
  amanecer: "from-[#3d2c4a] via-[#1c2140] to-[#040e1c]",
  dia: "from-[#0b3a63] via-[#082846] to-[#040e1c]",
  atardecer: "from-[#4a2c38] via-[#241732] to-[#040e1c]",
  noche: "from-[#091b35] via-[#051122] to-[#040e1c]",
}

function franjaHoraria(): Franja {
  const hora = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", hour12: false }).format(new Date())
  )
  if (hora >= 6 && hora < 9) return "amanecer"
  if (hora >= 9 && hora < 18) return "dia"
  if (hora >= 18 && hora < 21) return "atardecer"
  return "noche"
}

type NoatumSplineLoginProps = {
  onLogin: (user: any) => void
  theme: "light" | "dark"
  toggleTheme: () => void
  className?: string
  showGoogleLogin?: boolean
}

export function NoatumSplineLogin({
  onLogin,
  theme,
  toggleTheme,
  className,
  showGoogleLogin = true, // Enabled as requested
}: NoatumSplineLoginProps) {
  // Form states (kept exactly intact to preserve original logic)
  const [isSignUp, setIsSignUp] = useState(false)
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)

  // UI states
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState("")
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false)

  // Se calcula en un efecto (no en el render inicial) para que el HTML
  // que manda el servidor y el que arma el navegador al hidratar
  // coincidan siempre — la hora "ahora" nunca es exactamente la misma en
  // los dos lados. "noche" queda de arranque porque es el degradado
  // original que ya tenía este panel.
  const [franja, setFranja] = useState<Franja>("noche")
  useEffect(() => {
    setFranja(franjaHoraria())
  }, [])

  // Paso 2 del login (verificación por correo) — null mientras se
  // muestra el formulario de usuario/contraseña normal; se llena con el
  // token que devuelve /api/auth/login cuando la cuenta todavía no
  // verificó el código una vez y hay que confirmarlo antes de crear la
  // sesión real (ver components/auth/OtpStep.tsx).
  const [otpData, setOtpData] = useState<{ token: string; emailMasked: string } | null>(null)

  // Capturar errores provenientes de redirección de OAuth
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search)
      const urlError = params.get("error")
      if (urlError) {
        setError(urlError)
        // Limpiar parámetros url silenciosamente
        window.history.replaceState({}, document.title, window.location.pathname)
      }
    }
  }, [])

  // Si venimos de "Cambiar de usuario" en Perfil (la sesión de esa
  // cuenta ya no estaba fresca), Perfil dejó el username pendiente en
  // localStorage antes de cerrar sesión — se precarga acá para no hacer
  // que la persona lo vuelva a escribir, solo falta la contraseña.
  useEffect(() => {
    if (typeof window === "undefined") return
    const pending = localStorage.getItem("noatum_pending_switch_username")
    if (pending) {
      setUsername(pending)
      localStorage.removeItem("noatum_pending_switch_username")
    }
  }, [])

  // Safari en iOS solo aplica :active a un elemento si hay un listener de
  // touchstart en algún ancestro. El login vive fuera de AppShell (todavía
  // no hay sesión), así que sin esto ningún botón de esta pantalla daría
  // feedback al tocar, aunque tenga clases active:scale-* — se sentiría
  // "muerto" al usarlo con el dedo. No-op a propósito.
  useEffect(() => {
    const noop = () => {}
    document.documentElement.addEventListener("touchstart", noop, { passive: true })
    return () => document.documentElement.removeEventListener("touchstart", noop)
  }, [])

  const completeGoogleLogin = useCallback(async (accessToken: string) => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/auth/oauth-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access_token: accessToken }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "No se pudo completar el inicio de sesión con Google.")
      }
      // Limpiar el fragmento/parámetros que dejó la redirección de Google.
      window.history.replaceState({}, document.title, window.location.pathname)
      onLogin(data.user)
    } catch (err: any) {
      setError(err.message || "No se pudo iniciar sesión con Google.")
    } finally {
      setLoading(false)
    }
  }, [onLogin])

  // Al volver de Google (flujo implícito), el cliente de Supabase ya
  // procesó el token del fragmento de la URL antes de que este efecto
  // corra (detectSessionInUrl) — getSession() solo lee lo que ya quedó
  // disponible. Si hay sesión, se valida del lado del servidor
  // (oauth-sync) antes de crear la sesión propia de la app.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { getSupabaseBrowserClient } = await import("@/lib/supabase/client")
        const supabase = getSupabaseBrowserClient()
        const { data } = await supabase.auth.getSession()
        const accessToken = data?.session?.access_token
        if (accessToken && !cancelled) {
          await completeGoogleLogin(accessToken)
        }
      } catch {
        // Supabase no configurado o sin sesión de Google pendiente — no es
        // un error que deba mostrarse al usuario en la carga normal.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [completeGoogleLogin])

  const handleSubmit = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError("")

    if (!username.trim() || !password.trim() || (isSignUp && (!name.trim() || !email.trim()))) {
      setError("Por favor, completa todos los campos requeridos.")
      return
    }
    if (isSignUp && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Ingresa un correo electrónico válido.")
      return
    }

    setLoading(true)

    try {
      let next: { otp: { token: string; emailMasked: string } } | { user: any }

      if (isSignUp) {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: username.toLowerCase().trim(),
            password,
            name: name.trim(),
            email: email.toLowerCase().trim(),
          }),
        })
        const data = await res.json()
        if (!res.ok) {
          throw new Error(data.error || "Error al registrar el usuario")
        }
        // Mismo segundo paso que el login: confirma que la cuenta
        // recién creada es dueña del correo antes de dejarla entrar.
        next = { otp: { token: data.token, emailMasked: data.emailMasked } }
      } else {
        // Pasa SIEMPRE por authService.login(): es el único camino que
        // sabe cachear el hash offline tras un login online exitoso, y
        // el que reintenta contra esa credencial cacheada si fetch()
        // falla por falta de conexión (ver lib/services/authService.js).
        // Un fetch directo acá (como había antes) nunca activa ninguna
        // de las 2 cosas.
        const data = await authService.login(username.toLowerCase().trim(), password)
        next = data.requiresOtp ? { otp: { token: data.token, emailMasked: data.emailMasked } } : { user: data.user }
      }

      // Antes de cambiar de pantalla, el botón muestra un check en vez
      // de saltar directo — la contraseña quedó validada, y sin esto no
      // había ninguna señal visible de que el paso 1 salió bien antes de
      // que apareciera la pantalla de OTP o se cerrara el login.
      setLoading(false)
      setSuccess(true)
      await new Promise((resolve) => window.setTimeout(resolve, 450))

      if ("otp" in next) setOtpData(next.otp)
      else onLogin(next.user)
    } catch (err: any) {
      setError(err.message || "Ocurrió un error inesperado")
    } finally {
      setLoading(false)
      setSuccess(false)
    }
  }, [isSignUp, username, password, name, email, rememberMe, onLogin])

  // Manejador real de Google OAuth utilizando Supabase Client. Redirige a
  // la raíz (no a una API route): con flujo implícito el token vuelve en
  // el fragmento de la URL y lo procesa el efecto de arriba, no un
  // endpoint de servidor.
  const handleGoogleLogin = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const { getSupabaseBrowserClient } = await import("@/lib/supabase/client")
      const supabase = getSupabaseBrowserClient()
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
        },
      })
      if (oauthError) {
        throw oauthError
      }
      // No hace falta setLoading(false): signInWithOAuth redirige el
      // navegador completo a Google, este componente se desmonta.
    } catch (err: any) {
      setError(err.message || "No se pudo iniciar sesión con Google.")
      setLoading(false)
    }
  }, [])

  // Confirma el código de 4 dígitos del paso 2 — recién acá queda creada
  // la sesión real (ver lib/services/authService.js → verifyOtp). Si el
  // código es incorrecto, el error lo maneja el propio OtpStep (no toca
  // el estado de error del formulario de arriba).
  const handleVerifyOtp = useCallback(async (codigo: string) => {
    if (!otpData) return
    const data = await authService.verifyOtp(otpData.token, codigo)
    onLogin(data.user)
  }, [otpData, onLogin])

  const handleResendOtp = useCallback(async () => {
    if (!otpData) return
    await authService.resendOtp(otpData.token)
  }, [otpData])

  return (
    <div
      className={cn(
        "min-h-dvh w-full flex flex-col items-center justify-center p-0 lg:p-6 transition-colors duration-150 font-sans",
        theme === "dark" ? "bg-[#070b12] text-[#f8fafc]" : "bg-[#f3f7fa] text-slate-800",
        className
      )}
    >
      {/* CONTENEDOR PRINCIPAL CENTRADO Y UNIFICADO (1400PX MAX-WIDTH).
          Por debajo de lg (mismo quiebre que el panel dividido) va de
          borde a borde, sin card flotante ni esquinas redondeadas: en
          iOS una tarjeta blanca centrada sobre un fondo de otro color se
          lee como "una página web con un formulario adentro", no como la
          pantalla de login de una app — min-h-dvh (no min-h-screen) evita
          además el salto de layout típico de Safari cuando la barra de
          direcciones se oculta/aparece al hacer scroll. */}
      <div
        className={cn(
          "w-full max-w-[1400px] min-h-dvh lg:min-h-[820px] flex flex-col lg:flex-row rounded-none lg:rounded-[24px] overflow-hidden border-0 lg:border transition-all duration-150",
          theme === "dark" ? "bg-[#0b1320] border-white/5 shadow-slate-950/60" : "bg-white border-slate-200/50 shadow-slate-200/40"
        )}
      >
        
        {/* PANEL IZQUIERDO (41% ANCHO): BRANDING Y FOTOGRAFÍA FUSIONADA.
            El quiebre a panel dividido es en lg: (1024px) y no en md:
            (768px): a 768px de ancho (iPad en vertical) el 41% del panel
            deja muy poco espacio de lectura y el título se parte en
            palabras sueltas — por debajo de 1024px se usa el layout de una
            sola columna (igual que móvil), que ya es legible en cualquier
            ancho angosto. */}
        <div className={cn(
          "hidden lg:flex lg:w-[41%] flex-col justify-between p-12 bg-gradient-to-b relative overflow-hidden border-r border-white/5 shrink-0 transition-[background] duration-1000",
          FRANJA_GRADIENT[franja]
        )}>

          {/* Fotografía de la bodega real de Noatum: warehouse-bodega.jpg es
              un recorte permanente de warehouse.jpg (35%-58% de su alto)
              que ya no contiene ningún cartel ni texto de marca en ningún
              punto de la imagen — a diferencia de recortar con
              object-position sobre el original, este recorte es seguro en
              cualquier proporción de contenedor/viewport. */}
          <div className="absolute bottom-0 left-0 w-full h-[42%] z-0 pointer-events-none select-none">
            <img
              src="/warehouse-bodega.jpg"
              alt="Bodega de Noatum Logistics"
              className="w-full h-full object-cover opacity-60"
            />
            {/* Overlay azul corporativo suave */}
            <div className="absolute inset-0 bg-[#005495]/8" />

            {/* Degradados lineales extensos para eliminar cualquier borde evidente */}
            <div className="absolute top-0 left-0 w-full h-[50%] bg-gradient-to-b from-[#051122] to-transparent" />
            <div className="absolute bottom-0 left-0 w-full h-[20%] bg-gradient-to-t from-[#040e1c] to-transparent" />
          </div>

          {/* Logo real de Noatum: noatum-sidebar-logo.png es el símbolo solo,
              con transparencia real (a diferencia de logo.png, que trae
              fondo blanco sólido pegado) — va directo sobre el gradiente
              oscuro del panel, sin placa blanca, acompañado del nombre en
              texto blanco. */}
          <div className="relative z-10 select-none mb-12 w-fit mx-auto flex items-center gap-4 login-rise" style={{ "--rise-delay": "0ms" } as React.CSSProperties}>
            <img
              src="/noatum-sidebar-logo.png"
              alt=""
              className="h-16 w-auto object-contain"
            />
            <span className="text-2xl font-bold tracking-tight text-white">
              noatum <span className="font-medium text-slate-350">logistics</span>
            </span>
          </div>

          {/* Contenido con aire e intervalos amplios de separación. Cada
              bloque entra escalonado (login-rise + --rise-delay), en vez
              de aparecer todo junto de golpe al cargar la pantalla. */}
          <div className="relative z-10 my-auto py-6 flex flex-col gap-10">

            {/* Badge Pequeño */}
            <div className="login-rise" style={{ "--rise-delay": "80ms" } as React.CSSProperties}>
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded bg-[#0f2547] border border-blue-900/40 text-[#38bdf8] text-[11px] font-semibold tracking-wider uppercase">
                ERP Inteligente
              </span>
            </div>

            {/* Título: Peso mediano elegante y mayor interlineado */}
            <h2 className="text-3xl lg:text-[42px] xl:text-[46px] font-semibold text-white tracking-tight leading-[1.2] login-rise" style={{ "--rise-delay": "150ms" } as React.CSSProperties}>
              Gestión logística<br />
              sin límites
            </h2>

            {/* Subtítulo: Gris claro, mejor ancho de lectura */}
            <p className="text-slate-350 text-[15px] font-normal leading-relaxed max-w-[340px] login-rise" style={{ "--rise-delay": "220ms" } as React.CSSProperties}>
              Control total de tus operaciones, trazabilidad completa y decisiones basadas en datos en tiempo real.
            </p>

            {/* Lista de Beneficios: Iconos con tamaño 18px y stroke 1.75 */}
            <ul className="space-y-5 login-rise" style={{ "--rise-delay": "290ms" } as React.CSSProperties}>
              {[
                { icon: Gauge, text: "Dashboard en tiempo real" },
                { icon: Activity, text: "Trazabilidad completa" },
                { icon: BarChart3, text: "Reportes y análisis inteligentes" }
              ].map((item, i) => (
                <li key={i} className="flex items-center gap-3.5 text-slate-200 text-[15px] font-medium">
                  <div className="size-8 rounded-full border border-white/10 flex items-center justify-center text-sky-455 shrink-0 bg-white/5">
                    <item.icon size={18} strokeWidth={1.75} />
                  </div>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Panel vivo: reemplaza la sección de "beneficios genéricos" por
              un vistazo real a la bodega funcionando ahora mismo (ver
              EstadoBodegaPanel.tsx) — se queda oculto solo si el endpoint
              público todavía no respondió o falló. */}
          <div className="relative z-10 w-full login-rise" style={{ "--rise-delay": "340ms" } as React.CSSProperties}>
            <EstadoBodegaPanel className="max-w-[320px]" />
          </div>

          {/* Tarjeta de seguridad: Menos alto, más ancho y glass sutil */}
          <div className="relative z-10 w-full mt-auto pt-6 login-rise" style={{ "--rise-delay": "380ms" } as React.CSSProperties}>
            <div className="p-5 rounded-2xl bg-white/[0.06] border border-white/10 shadow-lg max-w-[280px]">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-blue-500/10 text-sky-455 shrink-0">
                  <ShieldCheck size={18} strokeWidth={1.75} />
                </div>
                <div>
                  <h4 className="text-[13px] font-semibold text-white mb-0.5">Plataforma segura</h4>
                  <p className="text-[11px] text-slate-355 leading-normal">
                    Tus datos están protegidos con los más altos estándares de seguridad.
                  </p>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* PANEL DERECHO (59% ANCHO): blanco continuo, sin tarjeta anidada visible.
            El tema de este componente se controla enteramente vía la prop
            `theme` (ternarios), no vía la clase `dark` de Tailwind — no hay
            ningún ancestro con la clase .theme-dark alrededor del login, así
            que cualquier utilidad `dark:` aquí nunca se activaría y quedaría
            como código muerto (causaba texto blanco invisible sobre fondo
            blanco en tema oscuro, el tema por defecto de la app). */}
        <div className={cn(
          "w-full lg:w-[59%] grow flex flex-col justify-center items-center px-6 sm:px-12 lg:px-12 relative overflow-y-auto shrink-0 transition-colors duration-150",
          "pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] lg:pt-12 lg:pb-12",
          theme === "dark" ? "bg-[#080d16]" : "bg-white"
        )}>

          {/* Mobile Logo: logo.png tiene fondo blanco sólido pegado a la
              imagen, así que antes se tapaba con una placa blanca — leía
              como un sticker pegado sobre el fondo, no como marca de app.
              noatum-sidebar-logo.png es el símbolo solo, con transparencia
              real: va directo sobre el fondo, sin plato, acompañado del
              nombre en texto (que sí se puede tintar según el tema).
              El resplandor de atrás usa el mismo color de FRANJA_GRADIENT
              que el panel izquierdo de desktop — en mobile ese panel no
              existe (lg:hidden), así que sin esto la hora del día no se
              notaba nunca en un celular. */}
          <div className="lg:hidden relative flex items-center justify-center gap-3 w-full mb-4 sm:mb-6 shrink-0 select-none">
            <div className={cn(
              "pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 w-[260px] h-[140px] rounded-full blur-3xl opacity-25 bg-gradient-to-r transition-[background] duration-1000",
              FRANJA_GRADIENT[franja]
            )} />
            <img
              src="/noatum-sidebar-logo.png"
              alt=""
              className="relative h-12 sm:h-14 w-auto object-contain"
            />
            <span className={cn(
              "relative text-xl sm:text-2xl font-bold tracking-tight",
              theme === "dark" ? "text-white" : "text-[#0f172a]"
            )}>
              noatum <span className={cn("font-medium", theme === "dark" ? "text-slate-400" : "text-slate-500")}>logistics</span>
            </span>
          </div>

          {/* El panel vivo (EstadoBodegaPanel) queda solo para desktop: en
              mobile, con el modo "Crear cuenta" (más campos) de por medio,
              esa tarjeta extra empujaba el resto del formulario y el
              enlace de "Crear cuenta" quedaba fuera de la pantalla sin
              scroll. La franja horaria sigue notándose en mobile igual,
              vía el resplandor de atrás del logo de arriba. */}

          {/* Contenido del login: mismo blanco que el panel, solo limita el ancho.
              py-12 fijo era pensado para desktop (donde sobra alto); en el
              tier base se reduce a py-4 para que el formulario completo
              (incluido el botón de Google) entre sin scroll extra en un
              iPhone SE. */}
          {/* El centrado vertical real lo hace el panel padre (justify-center
              + grow, que ahora sí ocupa el alto completo de la pantalla en
              mobile): si el contenido entra en la pantalla queda centrado
              parejo arriba/abajo, y si no entra (modo "Crear cuenta", con
              más campos) el panel scrollea solo sin recortar nada. Antes
              este div tenía su propio my-auto, que absorbía todo el espacio
              libre de un solo lado y dejaba un hueco enorme y asimétrico en
              pantallas altas (iPhone Pro Max). */}
          <div className="w-full max-w-[520px] py-4 sm:py-8 lg:py-12 relative">

            {/* Selector de Modo Claro/Oscuro: en mobile flota fijo cerca de
                la barra de estado (respetando el notch/isla dinámica),
                separado del bloque de título — antes vivía pegado al
                "Bienvenido de nuevo" y se sentía como un botón suelto en
                medio del formulario. En lg+ vuelve a anclarse dentro de la
                tarjeta, en su esquina superior derecha de siempre. */}
            <button
              type="button"
              onClick={toggleTheme}
              className={cn(
                "fixed z-30 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] right-4 lg:absolute lg:top-6 lg:right-6 p-2 rounded-lg border backdrop-blur-md transition-all duration-150 cursor-pointer active:scale-[0.95]",
                theme === "dark"
                  ? "bg-[#0b1320]/70 border-white/10 text-amber-400 hover:bg-white/5"
                  : "bg-white/70 border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-550/10"
              )}
              title={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            >
              {theme === "dark" ? <Sun size={18} strokeWidth={1.75} /> : <Moon size={18} strokeWidth={1.75} />}
            </button>

            {otpData ? (
              <OtpStep
                emailMasked={otpData.emailMasked}
                theme={theme}
                onVerify={handleVerifyOtp}
                onResend={handleResendOtp}
                onBack={() => setOtpData(null)}
              />
            ) : (
              <>

            {/* Header del Login */}
            <div className="mb-5 sm:mb-8 lg:pr-12 login-rise" style={{ "--rise-delay": "60ms" } as React.CSSProperties}>
              <h1 className={cn(
                "text-[26px] sm:text-[32px] font-semibold tracking-tight leading-none",
                theme === "dark" ? "text-white" : "text-[#0f172a]"
              )}>
                {isSignUp ? "Crea tu cuenta" : "Bienvenido de nuevo"}
              </h1>
              <p className={cn("mt-2.5 sm:mt-3.5 text-[14px] sm:text-[15px] font-normal leading-normal", theme === "dark" ? "text-slate-400" : "text-slate-500")}>
                {isSignUp ? "Regístrate para empezar a usar Noatum ERP" : "Inicia sesión para continuar en Noatum ERP"}
              </p>
            </div>

            {/* Banner de Mensaje de Error */}
            {error && (
              <div className={cn(
                "mb-6 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-[12px] leading-relaxed font-semibold flex items-center gap-2.5",
                theme === "dark" ? "text-red-400" : "text-red-500"
              )}>
                <div className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6 login-rise" style={{ "--rise-delay": "130ms" } as React.CSSProperties}>

              {/* Nombre completo: solo en modo de creación de cuenta */}
              {isSignUp && (
                <div className="space-y-1.5">
                  <label className={cn("text-[14px] font-semibold block mb-1 sm:mb-1.5", theme === "dark" ? "text-slate-350" : "text-[#334155]")}>
                    Nombre completo
                  </label>
                  <div className="group relative">
                    <UserPlus size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#005495] transition-colors" />
                    <input
                      type="text"
                      value={name}
                      autoComplete="name"
                      enterKeyHint="next"
                      placeholder="Ingresa tu nombre completo"
                      onChange={(e) => setName(e.target.value)}
                      className={cn(
                        "h-[52px] sm:h-[56px] w-full rounded-xl border pl-11 pr-4 text-[16px] outline-none transition-all",
                        theme === "dark"
                          ? "border-white/10 bg-[#0e1828] text-white focus:border-[#005495] focus:ring-2 focus:ring-[#005495]/30 focus:shadow-[0_0_0_4px_rgba(0,84,149,0.12)] placeholder:text-slate-600"
                          : "border-[#cbd5e1] bg-white text-slate-900 focus:border-[#005495] focus:ring-2 focus:ring-[#005495]/25 focus:shadow-[0_0_0_4px_rgba(0,84,149,0.08)] placeholder:text-slate-400"
                      )}
                      required
                    />
                  </div>
                </div>
              )}

              {/* Correo electrónico: solo en modo de creación de cuenta, obligatorio para poder restablecer la contraseña más adelante */}
              {isSignUp && (
                <div className="space-y-1.5">
                  <label className={cn("text-[14px] font-semibold block mb-1 sm:mb-1.5", theme === "dark" ? "text-slate-350" : "text-[#334155]")}>
                    Correo electrónico
                  </label>
                  <div className="group relative">
                    <Mail size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#005495] transition-colors" />
                    <input
                      type="email"
                      value={email}
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="next"
                      placeholder="Lo usaremos para restablecer tu contraseña"
                      onChange={(e) => setEmail(e.target.value)}
                      className={cn(
                        "h-[52px] sm:h-[56px] w-full rounded-xl border pl-11 pr-4 text-[16px] outline-none transition-all",
                        theme === "dark"
                          ? "border-white/10 bg-[#0e1828] text-white focus:border-[#005495] focus:ring-2 focus:ring-[#005495]/30 focus:shadow-[0_0_0_4px_rgba(0,84,149,0.12)] placeholder:text-slate-600"
                          : "border-[#cbd5e1] bg-white text-slate-900 focus:border-[#005495] focus:ring-2 focus:ring-[#005495]/25 focus:shadow-[0_0_0_4px_rgba(0,84,149,0.08)] placeholder:text-slate-400"
                      )}
                      required
                    />
                  </div>
                </div>
              )}

              {/* Primer Campo Dinámico (Usuario o Correo electrónico) */}
              <div className="space-y-1.5 transition-all duration-300">
                <div>
                  <label className={cn("text-[14px] font-semibold block mb-1 sm:mb-1.5", theme === "dark" ? "text-slate-350" : "text-[#334155]")}>
                    Usuario
                  </label>
                  <div className="group relative">
                    <UserRound size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#005495] transition-colors" />
                    <input
                      type="text"
                      value={username}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="next"
                      placeholder="Ingresa tu usuario"
                      onChange={(e) => setUsername(e.target.value)}
                      className={cn(
                        "h-[52px] sm:h-[56px] w-full rounded-xl border pl-11 pr-4 text-[16px] outline-none transition-all",
                        theme === "dark"
                          ? "border-white/10 bg-[#0e1828] text-white focus:border-[#005495] focus:ring-2 focus:ring-[#005495]/30 focus:shadow-[0_0_0_4px_rgba(0,84,149,0.12)] placeholder:text-slate-600"
                          : "border-[#cbd5e1] bg-white text-slate-900 focus:border-[#005495] focus:ring-2 focus:ring-[#005495]/25 focus:shadow-[0_0_0_4px_rgba(0,84,149,0.08)] placeholder:text-slate-400"
                      )}
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Campo Contraseña */}
              <div className="space-y-1.5">
                <label className={cn("text-[14px] font-semibold block mb-1 sm:mb-1.5", theme === "dark" ? "text-slate-350" : "text-[#334155]")}>
                  Contraseña
                </label>
                <div className="group relative">
                  <Lock size={18} strokeWidth={1.75} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#005495] transition-colors" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    autoComplete={isSignUp ? "new-password" : "current-password"}
                    enterKeyHint="go"
                    placeholder="••••••••••••"
                    onChange={(e) => setPassword(e.target.value)}
                    className={cn(
                      "h-[52px] sm:h-[56px] w-full rounded-xl border pl-11 pr-12 text-[16px] outline-none transition-all",
                      theme === "dark"
                        ? "border-white/10 bg-[#0e1828] text-white focus:border-[#005495] focus:ring-2 focus:ring-[#005495]/30 focus:shadow-[0_0_0_4px_rgba(0,84,149,0.12)] placeholder:text-slate-600"
                        : "border-[#cbd5e1] bg-white text-slate-900 focus:border-[#005495] focus:ring-2 focus:ring-[#005495]/25 focus:shadow-[0_0_0_4px_rgba(0,84,149,0.08)] placeholder:text-slate-400"
                    )}
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    onClick={() => setShowPassword(!showPassword)}
                    className={cn(
                      "absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-all active:scale-90 p-1.5 rounded cursor-pointer",
                      theme === "dark" ? "hover:text-slate-200" : "hover:text-slate-600"
                    )}
                  >
                    {showPassword ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
                  </button>
                </div>
              </div>

              {/* Recordar Sesión & Olvido Contraseña: solo tienen sentido al iniciar sesión */}
              {!isSignUp && (
                <div className="flex items-center justify-between pt-1 select-none">
                  <label className="flex items-center gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className={cn(
                        "rounded border text-[#005495] focus:ring-[#005495]/20 size-4.5 cursor-pointer transition-colors",
                        theme === "dark" ? "border-white/10 bg-[#0e1828]" : "border-[#cbd5e1] bg-white"
                      )}
                    />
                    <span className={cn(
                      "text-[14px] font-medium transition-colors",
                      theme === "dark" ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                    )}>
                      Recordarme
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setForgotPasswordOpen(true)}
                    className={cn(
                      "text-[14px] font-semibold transition-all hover:underline active:opacity-60 cursor-pointer",
                      theme === "dark" ? "text-sky-400 hover:text-sky-300" : "text-[#2563eb] hover:text-[#1d4ed8]"
                    )}
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>
              )}

              {/* Botón Ingresar / Crear cuenta */}
              <button
                type="submit"
                disabled={loading || success}
                className={cn(
                  "w-full h-[52px] sm:h-[56px] rounded-xl text-[16px] font-semibold text-white shadow-sm hover:shadow active:scale-[0.98] transition-all duration-200 disabled:cursor-wait cursor-pointer flex items-center justify-center gap-2",
                  success
                    ? "bg-emerald-500"
                    : "bg-gradient-to-r from-[#005495] via-[#0875b8] to-[#005495] hover:brightness-110 disabled:opacity-60"
                )}
              >
                {success ? (
                  <Check className="size-[18px] animate-scale-in" strokeWidth={2.5} />
                ) : loading ? (
                  <Loader2 className="size-[18px] animate-spin" />
                ) : isSignUp ? (
                  <>
                    <UserPlus size={18} strokeWidth={1.75} />
                    <span>Crear cuenta</span>
                  </>
                ) : (
                  <>
                    <LogIn size={18} strokeWidth={1.75} />
                    <span>Iniciar sesión</span>
                  </>
                )}
              </button>

            </form>

            {/* Divisor & Botón Google (Estilo Google Oficial) */}
            {showGoogleLogin && (
              <>
                <div className="flex items-center my-4 sm:my-6">
                  <div className={cn("flex-1 h-px", theme === "dark" ? "bg-white/10" : "bg-slate-200")} />
                  <span className={cn(
                    "px-3 text-[11px] font-semibold uppercase tracking-widest shrink-0",
                    theme === "dark" ? "text-slate-500" : "text-slate-450"
                  )}>o continúa con</span>
                  <div className={cn("flex-1 h-px", theme === "dark" ? "bg-white/10" : "bg-slate-200")} />
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className={cn(
                    "h-[52px] sm:h-[56px] w-full rounded-xl border shadow-sm transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-wait flex items-center justify-center gap-3 font-semibold text-[14px]",
                    theme === "dark"
                      ? "border-white/10 bg-[#0e1828] text-white hover:bg-white/[0.05]"
                      : "border-[#cbd5e1] bg-white text-slate-700 hover:bg-slate-550/5"
                  )}
                >
                  <svg className="size-5 shrink-0" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  <span>Continuar con Google</span>
                </button>
              </>
            )}

            {/* Alternar entre iniciar sesión y crear cuenta: el autoregistro
                crea la cuenta con rol operador (igual que el login con
                Google, que también crea la cuenta automáticamente), así
                que ambos caminos terminan en el mismo lugar. */}
            <div className={cn("mt-5 sm:mt-8 text-center pt-4 sm:pt-5 border-t", theme === "dark" ? "border-white/5" : "border-slate-100")}>
              <p className={cn("text-[14px] font-medium", theme === "dark" ? "text-slate-400" : "text-slate-500")}>
                {isSignUp ? "¿Ya tienes una cuenta?" : "¿No tienes una cuenta?"}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setError("")
                    setIsSignUp((prev) => !prev)
                  }}
                  className={cn("font-semibold hover:underline transition-all active:opacity-60 cursor-pointer", theme === "dark" ? "text-sky-400" : "text-[#2563eb]")}
                >
                  {isSignUp ? "Iniciar sesión" : "Crear cuenta"}
                </button>
              </p>
            </div>

              </>
            )}

          </div>
        </div>

      </div>

      <ForgotPasswordModal
        open={forgotPasswordOpen}
        theme={theme}
        onClose={() => setForgotPasswordOpen(false)}
      />

    </div>
  )
}
