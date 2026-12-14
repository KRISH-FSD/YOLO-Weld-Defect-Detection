import { useEffect, useRef, type RefObject } from 'react'

interface SmoothLinesFieldProps {
  hostRef: RefObject<HTMLElement | null>
}

const LINE_COUNT = 13
const STEP_PX = 14
const INFLUENCE_RADIUS = 190

export function SmoothLinesField({ hostRef }: SmoothLinesFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const maybeHost = hostRef.current
    const maybeCanvas = canvasRef.current
    if (!maybeHost || !maybeCanvas) return
    const maybeContext = maybeCanvas.getContext('2d')
    if (!maybeContext) return

    const hostEl: HTMLElement = maybeHost
    const canvasEl: HTMLCanvasElement = maybeCanvas
    const ctx: CanvasRenderingContext2D = maybeContext

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0
    let height = 0
    let frameId = 0
    let visible = true
    let phase = 0

    // Smoothed pointer coordinates for silky-smooth lag-free response.
    const targetPointer = { x: -9999, y: -9999, strength: 0 }
    const smoothPointer = { x: 0, y: 0, strength: 0 }

    function syncSize() {
      const rect = hostEl.getBoundingClientRect()
      width = Math.max(1, Math.round(rect.width))
      height = Math.max(1, Math.round(rect.height))
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvasEl.width = width * dpr
      canvasEl.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (smoothPointer.x === 0 && smoothPointer.y === 0) {
        smoothPointer.x = width * 0.5
        smoothPointer.y = height * 0.5
      }
      if (reducedMotion) {
        drawFrame(0)
      }
    }

    function drawFrame(t: number) {
      ctx.clearRect(0, 0, width, height)

      const topPad = height * 0.1
      const usableHeight = height * 0.8
      const rowGap = usableHeight / Math.max(1, LINE_COUNT - 1)
      const hasGlow = smoothPointer.strength > 0.01

      for (let i = 0; i < LINE_COUNT; i++) {
        const baseY = topPad + i * rowGap
        const rowRatio = i / Math.max(1, LINE_COUNT - 1)

        // Base calm warm-grey smooth line
        ctx.beginPath()
        const points: { x: number; y: number }[] = []

        for (let x = -STEP_PX; x <= width + STEP_PX; x += STEP_PX) {
          const wave1 = Math.sin(x * 0.0038 + t + i * 0.42) * 10
          const wave2 = Math.cos(x * 0.0021 - t * 0.65 + i * 0.7) * 6
          let y = baseY + wave1 + wave2

          if (hasGlow) {
            const dx = x - smoothPointer.x
            const dy = y - smoothPointer.y
            const dist = Math.hypot(dx, dy)
            if (dist < INFLUENCE_RADIUS) {
              const falloff = Math.cos((dist / INFLUENCE_RADIUS) * (Math.PI / 2))
              const smoothPush = falloff * falloff * smoothPointer.strength
              const direction = dy >= 0 ? 1 : -1
              y += direction * smoothPush * 18
            }
          }

          points.push({ x, y })
          if (points.length === 1) ctx.moveTo(x, y)
          else {
            const prev = points[points.length - 2]
            const midX = (prev.x + x) * 0.5
            const midY = (prev.y + y) * 0.5
            ctx.quadraticCurveTo(prev.x, prev.y, midX, midY)
          }
        }

        const baseAlpha = 0.13 + Math.sin(rowRatio * Math.PI) * 0.09
        ctx.strokeStyle = `rgba(118, 96, 88, ${baseAlpha})`
        ctx.lineWidth = 1.15
        ctx.stroke()

        // Smooth orange-to-dark-red highlight along the line near the pointer
        if (hasGlow) {
          const lineDist = Math.abs(baseY - smoothPointer.y)
          if (lineDist < INFLUENCE_RADIUS) {
            const proximity = 1 - lineDist / INFLUENCE_RADIUS
            const lineAlpha = proximity * proximity * smoothPointer.strength * 0.58
            const grad = ctx.createLinearGradient(
              smoothPointer.x - INFLUENCE_RADIUS,
              0,
              smoothPointer.x + INFLUENCE_RADIUS,
              0,
            )
            grad.addColorStop(0, 'rgba(234, 88, 12, 0)')
            grad.addColorStop(0.32, `rgba(255, 106, 0, ${lineAlpha})`)
            grad.addColorStop(0.55, `rgba(185, 28, 28, ${lineAlpha})`)
            grad.addColorStop(1, 'rgba(127, 29, 29, 0)')

            ctx.strokeStyle = grad
            ctx.lineWidth = 1.75
            ctx.stroke()
          }
        }
      }
    }

    function tick() {
      frameId = 0
      phase += 0.008

      // Smooth exponential damping
      smoothPointer.x += (targetPointer.x - smoothPointer.x) * 0.08
      smoothPointer.y += (targetPointer.y - smoothPointer.y) * 0.08
      smoothPointer.strength += (targetPointer.strength - smoothPointer.strength) * 0.07

      drawFrame(phase)

      if (visible && !reducedMotion) {
        frameId = requestAnimationFrame(tick)
      }
    }

    function startLoop() {
      if (!reducedMotion && visible && !frameId) {
        frameId = requestAnimationFrame(tick)
      }
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') return
      const rect = hostEl.getBoundingClientRect()
      targetPointer.x = event.clientX - rect.left
      targetPointer.y = event.clientY - rect.top
      targetPointer.strength = 1
      canvasEl.dataset.pointerActive = 'true'
    }

    function onPointerLeave() {
      targetPointer.strength = 0
      canvasEl.dataset.pointerActive = 'false'
    }

    const resizeObserver = new ResizeObserver(syncSize)
    resizeObserver.observe(hostEl)

    const visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) startLoop()
      else if (frameId) {
        cancelAnimationFrame(frameId)
        frameId = 0
      }
    })
    visibilityObserver.observe(hostEl)

    hostEl.addEventListener('pointermove', onPointerMove)
    hostEl.addEventListener('pointerleave', onPointerLeave)
    syncSize()
    startLoop()

    return () => {
      cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      visibilityObserver.disconnect()
      hostEl.removeEventListener('pointermove', onPointerMove)
      hostEl.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [hostRef])

  return <canvas ref={canvasRef} className="hero-lines-canvas" data-pointer-active="false" aria-hidden="true" />
}
