export type Mode = 'image' | 'video' | 'webcam'
export type WeldLabel = 'Good Weld' | 'Bad Weld' | 'Defect'

export interface Detection {
  id: number
  label: WeldLabel
  confidence: number
  box: [number, number, number, number]
}

export interface Prediction {
  width: number
  height: number
  inference_ms: number
  detections: Detection[]
}

export type VideoFrame = Prediction & { time: number }
type VideoEvent =
  | { type: 'start'; total: number | null; fps: number }
  | (VideoFrame & { type: 'frame'; processed: number })
  | { type: 'done'; processed: number }
  | { type: 'error'; message: string }

export interface ModelStatus {
  ready: boolean
  device: string | null
  message: string | null
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function checked(response: Response) {
  if (response.ok) return response
  const body = await response.json().catch(() => null)
  const message = typeof body?.detail === 'string' ? body.detail : 'The inspection request failed. Try again.'
  throw new ApiError(response.status, message)
}

export async function getHealth(signal: AbortSignal): Promise<ModelStatus> {
  return (await checked(await fetch('/api/health', { signal }))).json()
}

function send(mode: Mode, file: Blob, name: string, signal: AbortSignal) {
  const body = new FormData()
  body.append('file', file, name)
  return fetch('/api/' + mode, { method: 'POST', body, signal }).then(checked)
}

export async function inspectFrame(mode: 'image' | 'webcam', file: Blob, name: string, signal: AbortSignal): Promise<Prediction> {
  return (await send(mode, file, name, signal)).json()
}

export async function inspectVideo(file: File, signal: AbortSignal, onEvent: (event: Exclude<VideoEvent, { type: 'error' }>) => void) {
  const response = await send('video', file, file.name, signal)
  if (!response.body) throw new Error('The video response could not be read.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) throw new Error('The video stream ended before processing finished.')
      pending += value
      let boundary = pending.indexOf('\n')
      while (boundary !== -1) {
        const line = pending.slice(0, boundary)
        pending = pending.slice(boundary + 1)
        if (line.trim()) {
          const event = JSON.parse(line) as VideoEvent
          if (event.type === 'error') throw new Error(event.message)
          onEvent(event)
          if (event.type === 'done') return
        }
        boundary = pending.indexOf('\n')
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export function frameAt(frames: VideoFrame[], time: number) {
  let first = 0
  let last = frames.length
  while (first < last) {
    const middle = (first + last) >>> 1
    if (frames[middle].time <= time + 0.002) first = middle + 1
    else last = middle
  }
  return frames[first - 1] ?? null
}

export function errorMessage(error: unknown) {
  if (error instanceof TypeError) return 'Could not reach the inspection server. Check that it is running and try again.'
  return error instanceof Error ? error.message : 'Inspection failed. Try again.'
}
