import { AlertCircle, Check, CircleAlert, ScanLine, TriangleAlert, X } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { frameAt, type Detection, type Mode } from './api'
import { InspectionPreview, percent, tones } from './InspectionPreview'
import { useReveal, useSelectionFlash } from './motion'
import { useUpload } from './useUpload'
import { useWebcam } from './useWebcam'

const icons = { 'Good Weld': Check, 'Bad Weld': X, Defect: AlertCircle }

interface WorkbenchProps {
  mode: Mode
  onChooseMode: (mode: Mode, focusTab?: boolean) => void
  pendingTabFocus: RefObject<boolean>
  threshold: number
  setThreshold: (threshold: number) => void
  draggingFile: boolean
  droppedFile: File | null
}

export function Workbench({
  mode,
  onChooseMode,
  pendingTabFocus,
  threshold,
  setThreshold,
  draggingFile,
  droppedFile,
}: WorkbenchProps) {
  const section = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const isVideo = mode === 'video'
  const isWebcam = mode === 'webcam'
  const upload = useUpload(isVideo ? 'video' : 'image', mode === 'image')
  const webcam = useWebcam(video)
  const [annotated, setAnnotated] = useState(true)
  const [selection, setSelection] = useState<{ id: number; scope: number } | null>(null)
  const [flash, setFlash] = useState(0)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [mediaError, setMediaError] = useState(false)
  const sourceUrl = upload.source?.url

  useReveal(section, 'panel')
  useSelectionFlash(section, flash)

  useEffect(() => {
    const media = video.current
    if (!isVideo || !media?.requestVideoFrameCallback) return
    let callback = 0
    const sync = (_now: number, frame: VideoFrameCallbackMetadata) => {
      setTime(frame.mediaTime)
      callback = media.requestVideoFrameCallback(sync)
    }
    callback = media.requestVideoFrameCallback(sync)
    return () => media.cancelVideoFrameCallback(callback)
  }, [isVideo, sourceUrl])

  const frame = isVideo ? frameAt(upload.frames, time) : null
  const prediction = isWebcam ? webcam.prediction : isVideo ? frame : upload.imageResult
  const scope = frame?.time ?? -1
  const detections = prediction?.detections.filter((detection) => detection.confidence >= threshold / 100) ?? []
  const selected = selection?.scope === scope && detections.some((entry) => entry.id === selection.id)
    ? selection.id : null
  const busy = isWebcam ? webcam.state === 'starting' || (webcam.state === 'live' && !prediction) : upload.busy
  const previewError = isVideo
    ? 'This browser cannot play the video. Try a video encoded as H.264 MP4 or VP8/VP9 WebM.'
    : 'This image could not be displayed. Try a different JPEG, PNG, or WebP image.'
  const error = isWebcam ? webcam.error : upload.error || (mediaError && !busy ? previewError : '')
  const progress = isVideo ? upload.progress : null

  function replace(file: File) {
    void upload.upload(file, () => {
      setSelection(null)
      setMediaError(false)
      setTime(0)
      setDuration(0)
      setPlaying(false)
    })
  }

  const inspectDrop = useEffectEvent((file: File) => {
    replace(file)
    section.current?.scrollIntoView({ block: 'start' })
  })

  useEffect(() => {
    if (!droppedFile) return
    const frame = requestAnimationFrame(() => inspectDrop(droppedFile))
    return () => cancelAnimationFrame(frame)
  }, [droppedFile])

  function select(id: number) {
    if (isVideo) video.current?.pause()
    setAnnotated(true)
    setSelection({ id, scope })
    setFlash((value) => value + 1)
  }

  function togglePlayback() {
    const element = video.current
    if (!element) return
    if (element.paused) {
      setSelection(null)
      void element.play().catch(() => setMediaError(true))
    } else element.pause()
  }

  return (
    <div
      className="workspace"
      id="inspection-panel"
      role="tabpanel"
      aria-labelledby={'tab-' + mode}
      tabIndex={0}
      ref={section}
    >
      <div className="preview-column min-w-0">
        <InspectionPreview
          mode={mode} onChooseMode={onChooseMode} pendingTabFocus={pendingTabFocus}
          source={upload.source} video={video} detections={detections}
          selected={selected} select={select} annotated={annotated} changeView={setAnnotated}
          upload={replace} draggingFile={draggingFile} busy={busy} cameraState={webcam.state}
          cameraAction={() => {
            setSelection(null)
            if (webcam.state === 'idle') void webcam.start()
            else webcam.stop()
          }}
          playback={{ time, duration, playing, onTime: setTime, onDuration: setDuration, onPlaying: setPlaying, toggle: togglePlayback }}
          onMediaError={() => setMediaError(true)}
        />
        {isVideo && (busy || progress?.done) && (
          <div className="progress-panel glass">
            <div className="flex items-center justify-between gap-2">
              <span>{progress?.done ? 'Video processed' : progress ? 'Processing video…' : 'Uploading video…'}</span>
              {busy
                ? <button type="button" onClick={upload.cancel}>Cancel</button>
                : <span className="tabular-nums">{progress?.processed} frames</span>}
            </div>
            {busy && <progress aria-label="Video processing progress"
              max={progress?.total || undefined} value={progress?.total ? Math.min(progress.processed, progress.total) : undefined} />}
            {busy && progress && <p>{progress.processed}{progress.total ? ' / ' + progress.total : ''} frames</p>}
          </div>
        )}
        {error && <p className="error-line" role="alert"><TriangleAlert size={18} aria-hidden="true" />{error}</p>}
      </div>
      <aside className="results-card surface flex flex-col" aria-labelledby="results-title">
        <h2 id="results-title">Detections</h2>
        <div className="threshold-panel">
          <label htmlFor="threshold">Confidence threshold</label>
          <div className="slider-line flex items-center gap-3">
            <input
              id="threshold" type="range" min="5" max="100" step="1" value={threshold}
              aria-valuetext={threshold + '%'}
              onChange={(event) => setThreshold(event.currentTarget.valueAsNumber)}
              style={{ '--slider-fill': ((threshold - 5) / 95 * 100) + '%' } as CSSProperties}
            />
            <output htmlFor="threshold">{threshold}%</output>
          </div>
        </div>
        {detections.length > 0
          ? <DetectionList detections={detections} selected={selected} select={select} />
          : (
            <div className="results-empty flex items-start gap-2.5" role="status">
              <ScanLine size={19} aria-hidden="true" />
              <span>{prediction ? 'No detections at this threshold' : busy ? 'Waiting for model results…' : 'Results will appear here.'}</span>
            </div>
          )}
        {prediction && (
          <p className="timing">Model inference time <span>{Math.round(prediction.inference_ms)} ms</span></p>
        )}
      </aside>
    </div>
  )
}

function DetectionList({ detections, selected, select }: {
  detections: Detection[]
  selected: number | null
  select: (id: number) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  useReveal(list, 'result')
  return (
    <ul ref={list} className="detection-list" aria-label="Detected welds">
      {detections.map((entry) => {
        const Icon = icons[entry.label]
        const isSelected = entry.id === selected
        return (
          <li key={entry.id}>
            <button
              type="button" className="detection-row flex w-full items-center gap-3"
              data-tone={tones[entry.label]} data-selected={isSelected} aria-pressed={isSelected}
              onClick={() => select(entry.id)}
            >
              <span className="type-icon"><Icon size={18} aria-hidden="true" strokeWidth={2.15} /></span>
              <span className="detection-name">{entry.label}</span>
              <span className="detection-score">{percent(entry.confidence)}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
