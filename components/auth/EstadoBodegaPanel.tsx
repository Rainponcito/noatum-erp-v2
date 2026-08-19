"use client"

import { useEffect, useState } from "react"
import { PackageCheck, Truck } from "lucide-react"
import { cn } from "@/lib/utils"

type EstadoBodega = {
  turno: {
    A: { enTurno: boolean; dia?: number; deDias?: number; diasParaVolver?: number }
    B: { enTurno: boolean; dia?: number; deDias?: number; diasParaVolver?: number }
    activo: "A" | "B"
  } | null
  hoy: { recepciones: number; despachos: number; movimientos: number } | null
}

function textoTurno(letra: "A" | "B", t: { enTurno: boolean; dia?: number; deDias?: number; diasParaVolver?: number }) {
  if (t.enTurno) return `Turno ${letra} en terreno · día ${t.dia} de ${t.deDias}`
  return `Turno ${letra} descansando · vuelve en ${t.diasParaVolver} día${t.diasParaVolver === 1 ? "" : "s"}`
}

// Panel izquierdo del login en desktop (ver noatum-spline-login.tsx): en
// vez de ser solo una foto fija, muestra un vistazo real y en vivo de la
// bodega — qué cuadrilla está en terreno hoy y cuántos movimientos van en
// el día. En mobile ese panel izquierdo completo no existe (queda oculto
// con lg:hidden), así que este mismo componente se reusa también ahí,
// justo bajo el logo — por eso admite `theme`: el panel izquierdo de
// desktop siempre es oscuro (fondo fijo), pero en mobile el panel derecho
// sí cambia entre claro/oscuro, y el glass oscuro fijo se veía roto sobre
// fondo blanco.
//
// Se pide SIN sesión (/api/public/estado-bodega, ver ese archivo para el
// porqué es seguro exponerlo así) y nunca rompe el login si falla: si no
// hay datos, el panel simplemente no se muestra.
export function EstadoBodegaPanel({ className, theme = "dark" }: { className?: string; theme?: "light" | "dark" }) {
  const [estado, setEstado] = useState<EstadoBodega | null>(null)

  useEffect(() => {
    let cancelled = false
    const cargar = async () => {
      try {
        const res = await fetch("/api/public/estado-bodega")
        const data = await res.json()
        if (!cancelled) setEstado(data)
      } catch {
        // Silencioso a propósito: sin esto la pantalla de login no debe
        // mostrar ningún error, solo se queda sin el panel vivo.
      }
    }
    cargar()
    const interval = window.setInterval(cargar, 60_000)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [])

  if (!estado?.turno) return null
  // En los 2 días de entrega compartida (el día 8 de un turno = día 1 del
  // otro) estadoDeCuadrilla marca a AMBOS como "en terreno" — `activo` ya
  // viene resuelto por hora desde el servidor (turnoDeEvento), no hay que
  // volver a adivinar acá cuál de los dos es.
  const turnoEnTerreno = estado.turno.activo
  const estadoTurno = estado.turno[turnoEnTerreno]

  const dark = theme === "dark"

  return (
    <div className={cn(
      "p-4 sm:p-5 rounded-2xl border shadow-lg",
      dark ? "bg-white/[0.06] border-white/10" : "bg-[#f0f7ff] border-[#cfe3f7]",
      className
    )}>
      <div className="flex items-center gap-2 mb-3">
        <span className="relative flex size-2">
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
          <span className="relative inline-flex rounded-full size-2 bg-emerald-400" />
        </span>
        <span className="text-[11px] font-semibold tracking-wider uppercase text-emerald-500">Bodega en vivo</span>
      </div>

      <p className={cn("text-[13px] font-semibold mb-3", dark ? "text-white" : "text-[#0f172a]")}>
        {textoTurno(turnoEnTerreno, estadoTurno)}
      </p>

      {estado.hoy && (
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <PackageCheck size={15} strokeWidth={1.75} className="text-sky-455" />
            <span className={cn("text-[12px]", dark ? "text-slate-350" : "text-slate-500")}>
              <span className={cn("font-semibold", dark ? "text-white" : "text-[#0f172a]")}>{estado.hoy.recepciones}</span> recepciones hoy
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Truck size={15} strokeWidth={1.75} className="text-sky-455" />
            <span className={cn("text-[12px]", dark ? "text-slate-350" : "text-slate-500")}>
              <span className={cn("font-semibold", dark ? "text-white" : "text-[#0f172a]")}>{estado.hoy.despachos}</span> despachos hoy
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
