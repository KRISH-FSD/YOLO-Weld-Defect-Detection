import { useEffect, useRef, useState } from 'react'
import { errorMessage, inspectFrame, inspectVideo, type Prediction, type VideoFrame } from './api'

const SAMPLE = '/weld-sample.jpg'
const MB = 1024 * 1024

export const uploadTypes = {
  image: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
  video: '.mp4,.mov,.webm,video/mp4,video/quicktime,video/webm',
}

const uploadExtensions = { image: /\.(jpe?g|png|webp)$/i, video: /\.(mp4|mov|webm)$/i }

export function getUploadMode(file: File): 'image' | 'video' | undefined {
  if (uploadExtensions.image.test(file.name)) return 'image'
  if (uploadExtensions.video.test(file.name)) return 'video'
  if (uploadTypes.image.split(',').includes(file.type)) return 'image'
  if (uploadTypes.video.split(',').includes(file.type)) return 'video'
}

interface Source {
  url: string
  name: string
}

interface Progress {
  processed: number
  total: number | null
  done: boolean
}

export function useUpload(mode: 'image' | 'video', loadSample: boolean) {
  const [source, setSource] = useState<Source | null>(
    loadSample ? { url: SAMPLE, name: 'Weld sample.jpg' } : null,
  )
  const [imageResult, setImageResult] = useState<Prediction | null>(null)
  const [frames, setFrames] = useState<VideoFrame[]>([])
  const [progress, setProgress] = useState<Progress | null>(null)
  const [busy, setBusy] = useState(loadSample)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const objectUrl = useRef<string | null>(null)

  useEffect(() => {
    if (loadSample) {
      const controller = new AbortController()
      request.current = controller
      fetch(SAMPLE, { signal: controller.signal })
        .then((response) => {
          if (!response.ok) throw new Error('The sample image could not be loaded.')
          return response.blob()
        })
        .then((blob) => inspectFrame('image', blob, 'weld-sample.jpg', controller.signal))
        .then((result) => {
          if (!controller.signal.aborted) setImageResult(result)
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setError(errorMessage(error))
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false)
        })
    }
    return () => {
      request.current?.abort()
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    }
  }, [loadSample])

  async function upload(file: File, onAccepted: () => void) {
    const isImage = mode === 'image'
    if (getUploadMode(file) !== mode) {
      setError(isImage ? 'Choose a JPEG, PNG, or WebP image.' : 'Choose an MP4, MOV, or WebM video.')
      return
    }
    const max = isImage ? 12 : 64
    if (file.size === 0 || file.size > max * MB) {
      setError(file.size === 0 ? 'This file is empty. Choose another file.' : 'Choose a file up to ' + max + ' MB.')
      return
    }

    request.current?.abort()
    onAccepted()
    const controller = new AbortController()
    request.current = controller
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    objectUrl.current = URL.createObjectURL(file)
    setSource({ url: objectUrl.current, name: file.name })
    setError('')
    setBusy(true)
    setImageResult(null)
    setFrames([])
    setProgress(null)

    try {
      if (isImage) {
        const prediction = await inspectFrame('image', file, file.name, controller.signal)
        if (!controller.signal.aborted) setImageResult(prediction)
      } else {
        const received: VideoFrame[] = []
        let total: number | null = null
        let updatedAt = 0
        await inspectVideo(file, controller.signal, (event) => {
          if (controller.signal.aborted) return
          if (event.type === 'start') {
            total = event.total
            setProgress({ processed: 0, total, done: false })
          } else if (event.type === 'done') {
            setFrames(received)
            setProgress({ processed: event.processed, total: event.processed, done: true })
          } else {
            received.push(event)
            if (performance.now() - updatedAt >= 110) {
              setFrames(received.slice())
              setProgress({ processed: event.processed, total, done: false })
              updatedAt = performance.now()
            }
          }
        })
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(errorMessage(error))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function cancel() {
    request.current?.abort()
    setProgress(null)
    setFrames([])
    setBusy(false)
  }

  return { source, imageResult, frames, progress, busy, error, upload, cancel }
}
