"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  motion,
  useSpring,
  useTransform,
  type SpringOptions,
} from "framer-motion"
import { cn } from "@/lib/utils"

type SpotlightProps = {
  className?: string
  size?: number
  springOptions?: SpringOptions
}

export function Spotlight({
  className,
  size = 320,
  springOptions = { bounce: 0, stiffness: 160, damping: 24 },
}: SpotlightProps) {
  const anchorRef = useRef<HTMLDivElement>(null)
  const [parent, setParent] = useState<HTMLElement | null>(null)
  const [visible, setVisible] = useState(false)

  const mouseX = useSpring(0, springOptions)
  const mouseY = useSpring(0, springOptions)

  const left = useTransform(mouseX, (x) => `${x - size / 2}px`)
  const top = useTransform(mouseY, (y) => `${y - size / 2}px`)

  useEffect(() => {
    const nextParent = anchorRef.current?.parentElement ?? null
    if (!nextParent) return

    nextParent.style.position = "relative"
    nextParent.style.overflow = "hidden"
    setParent(nextParent)
  }, [])

  const onMove = useCallback(
    (event: MouseEvent) => {
      if (!parent) return
      const rect = parent.getBoundingClientRect()
      mouseX.set(event.clientX - rect.left)
      mouseY.set(event.clientY - rect.top)
    },
    [mouseX, mouseY, parent],
  )

  useEffect(() => {
    if (!parent) return

    const onEnter = () => setVisible(true)
    const onLeave = () => setVisible(false)

    parent.addEventListener("mousemove", onMove)
    parent.addEventListener("mouseenter", onEnter)
    parent.addEventListener("mouseleave", onLeave)

    return () => {
      parent.removeEventListener("mousemove", onMove)
      parent.removeEventListener("mouseenter", onEnter)
      parent.removeEventListener("mouseleave", onLeave)
    }
  }, [onMove, parent])

  return (
    <motion.div
      ref={anchorRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute rounded-full",
        "bg-[radial-gradient(circle_at_center,rgba(101,197,255,0.36),rgba(0,84,149,0.12)_48%,transparent_74%)]",
        "blur-2xl transition-opacity duration-300",
        visible ? "opacity-100" : "opacity-45",
        className,
      )}
      style={{ width: size, height: size, left, top }}
    />
  )
}
