import { useEffect, useRef, useState, type RefObject } from 'react'
import { ApiError, errorMessage, inspectFrame, type Detection, type Prediction } from './api'

function overlap(first: Detection, second: Detection) {
  const [a, b, c, d] = first.box
  const [e, f, g, h] = second.box
  const area = Math.max(0, Math.min(c, g) - Math.max(a, e)) * Math.max(0, Math.min(d, h) - Math.max(b, f))
  return area / ((c - a) * (d - b) + (g - e) * (h - f) - area || 1)
}

function matchDetections(previous: Detection[], current: Detection[], nextId: () => number) {
  const assigned = new Set<number>()
  return current.map((detection) => {
    let id: number | undefined
    let best = 0.3
    for (const prior of previous) {
      if (prior.label !== detection.label || assigned.has(prior.id)) continue
      const score = overlap(prior, detection)
      if (score > best) {
        id = prior.id
        best = score
      }
    }
    const chosen = id ?? nextId()
    assigned.add(chosen)
    return { ...detection, id: chosen }
  })
}

function explainCamera(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Camera access was denied. Allow camera access in your browser and try again.'
    }
    if (error.name === 'NotFoundError') return 'No camera was found. Connect a camera and try again.'
    if (error.name === 'NotReadableError') return 'Could not start the camera. Close other apps using it and try again.'
  }
  return errorMessage(error)
}

export function useWebcam(video: RefObject<HTMLVideoElement | null>) {
  const [state, setState] = useState<'idle' | 'starting' | 'live'>('idle')
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [error, setError] = useState('')
  const control = useRef<AbortController | null>(null)

  useEffect(() => () => control.current?.abort(), [])

  async function start() {
    if (control.current && !control.current.signal.aborted) return
    setError('')
    setPrediction(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access needs HTTPS or localhost in a browser with webcam support.')
      return
    }

    const controller = new AbortController()
    const signal = controller.signal
    control.current = controller
    setState('starting')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: 'environment' } },
      })
      const target = video.current
      const release = () => {
        for (const track of stream.getTracks()) track.stop()
        if (target?.srcObject === stream) target.srcObject = null
      }
      if (signal.aborted || !target) {
        release()
        return
      }
      signal.addEventListener('abort', release, { once: true })
      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => {
          if (!signal.aborted) {
            stop()
            setError('The camera disconnected. Start it again when it is available.')
          }
        }, { once: true })
      }
      target.srcObject = stream
      await target.play()
      if (signal.aborted) return
      setState('live')

      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not prepare the camera frame.')
      let timeout = 0
      let previous: Detection[] = []
      let id = 0
      signal.addEventListener('abort', () => window.clearTimeout(timeout), { once: true })

      async function tick() {
        if (signal.aborted || !target || !context) return
        try {
          if (target.videoWidth && target.readyState >= 2) {
            const scale = Math.min(1, 960 / Math.max(target.videoWidth, target.videoHeight))
            const width = Math.max(1, Math.round(target.videoWidth * scale))
            const height = Math.max(1, Math.round(target.videoHeight * scale))
            if (width !== canvas.width || height !== canvas.height) {
              canvas.width = width
              canvas.height = height
            }
            context.drawImage(target, 0, 0, width, height)
            const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86))
            if (blob && !signal.aborted) {
              const result = await inspectFrame('webcam', blob, 'camera.jpg', signal)
              if (signal.aborted) return
              previous = matchDetections(previous, result.detections, () => ++id)
              setPrediction({ ...result, detections: previous })
            }
          }
        } catch (error) {
          if (signal.aborted) return
          if (!(error instanceof ApiError && error.status === 429)) {
            stop()
            setError(errorMessage(error))
            return
          }
        }
        if (!signal.aborted) timeout = window.setTimeout(tick, 145)
      }

      void tick()
    } catch (error) {
      if (!signal.aborted) {
        stop()
        setError(explainCamera(error))
      }
    }
  }

  function stop() {
    control.current?.abort()
    setState('idle')
    setPrediction(null)
  }

  return { state, prediction, error, start, stop }
}
