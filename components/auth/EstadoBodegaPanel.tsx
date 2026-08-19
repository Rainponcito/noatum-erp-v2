"use client"

import { useEffect, useState } from "react"
import { PackageCheck, Truck } from "lucide-react"
import { cn } from "@/lib/utils"

type EstadoBodega = {
  turno: {
    A: { enTurno: boolean; dia?: number; deDias?: number; diasParaVolver?: number }
    B: { enTurno: boolean; dia?: number; deDias?: number; diasParaVolver?: number }
  } | null
  hoy: { recepciones: number; despachos: number; movimientos: number } | null
}

function textoTurno(letra: "A" | "B", t: { enTurno: boolean; dia?: number; deDias?: number; diasParaVolver?: number }) {
  if (t.enTurno) return `Turno ${letra} en terreno · día ${t.dia} de ${t.deDias}`
  return `Turno ${letra} descansando · vuelve en ${t.diasParaVolver} día${t.diasParaVolver === 1 ? "" : "s"}`
}

// Panel izquierdo del login (ver noatum-spline-login.tsx): en vez de ser
// solo una foto fija, muestra un vistazo real y en vivo de la bodega —
// qué cuadrilla está en terreno hoy y cuántos movimientos van en el día.
// Se pide SIN sesión (/api/public/estado-bodega, ver ese archivo para el
// porqué es seguro exponerlo así) y nunca rompe el login si falla: si no
// hay datos, el panel simplemente no se muestra.
export function EstadoBodegaPanel({ className }: { className?: string }) {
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
  const turnoEnTerreno = estado.turno.A.enTurno ? "A" : "B"
  const estadoTurno = estado.turno[turnoEnTerreno]

  return (
    <div className={cn("p-5 rounded-2xl bg-white/[0.06] border border-white/10 shadow-lg", className)}>
      <div className="flex items-center gap-2 mb-3.5">
        <span className="relative flex size-2">
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
          <span className="relative inline-flex rounded-full size-2 bg-emerald-400" />
        </span>
        <span className="text-[11px] font-semibold tracking-wider uppercase text-emerald-400">Bodega en vivo</span>
      </div>

      <p className="text-[13px] font-semibold text-white mb-3">{textoTurno(turnoEnTerreno, estadoTurno)}</p>

      {estado.hoy && (
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <PackageCheck size={15} strokeWidth={1.75} className="text-sky-455" />
            <span className="text-[12px] text-slate-350">
              <span className="font-semibold text-white">{estado.hoy.recepciones}</span> recepciones hoy
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Truck size={15} strokeWidth={1.75} className="text-sky-455" />
            <span className="text-[12px] text-slate-350">
              <span className="font-semibold text-white">{estado.hoy.despachos}</span> despachos hoy
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
