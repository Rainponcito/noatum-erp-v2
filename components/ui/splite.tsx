"use client"

import { Suspense, lazy, type ComponentProps } from "react"
import { Application } from "@splinetool/runtime"

// Parche global para interceptar la propiedad _renderer y anular la marca de agua
try {
  if (Application && Application.prototype) {
    Object.defineProperty(Application.prototype, "_renderer", {
      get() {
        return this.__renderer
      },
      set(val) {
        this.__renderer = val
        if (val && val.pipeline) {
          val.pipeline.setWatermark = () => {
            // No-op
          }
          if (val.pipeline.watermarkPass) {
            val.pipeline.watermarkPass.enabled = false
          }
          if (val.pipeline.watermarkTexture) {
            val.pipeline.watermarkTexture = null
          }
        }
      },
      configurable: true,
      enumerable: true,
    })
  }
} catch (e) {
  console.warn("No se pudo aplicar el parche global de marca de agua:", e)
}

const Spline = lazy(() => import("@splinetool/react-spline"))

interface SplineSceneProps
  extends Omit<ComponentProps<typeof Spline>, "scene" | "onLoad"> {
  scene: string
  className?: string
  onLoad?: (app: Application) => void
}

export function SplineScene({
  scene,
  className,
  onLoad,
  ...props
}: SplineSceneProps) {
  return (
    <Suspense
      fallback={
        <div className="flex h-full w-full items-center justify-center">
          <span className="noatum-spline-loader" aria-label="Cargando escena 3D" />
        </div>
      }
    >
      <Spline
        scene={scene}
        className={className}
        onLoad={onLoad}
        {...props}
      />
    </Suspense>
  )
}
