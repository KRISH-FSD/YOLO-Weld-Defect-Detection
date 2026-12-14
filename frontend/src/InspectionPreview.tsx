import {
  Camera, Image, ImagePlus, Pause, Play, Square, Upload, Video,
} from 'lucide-react'
import {
  useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject, type SyntheticEvent,
} from 'react'
import type { Detection, Mode } from './api'
import { uploadTypes } from './useUpload'

const modes = [
  { id: 'image', label: 'Image', icon: Image },
  { id: 'video', label: 'Video', icon: Video },
  { id: 'webcam', label: 'Webcam', icon: Camera },
] as const

export const tones = { 'Good Weld': 'good', 'Bad Weld': 'bad', Defect: 'defect' } as const
export const percent = (confidence: number) => Math.round(confidence * 100) + '%'

interface PreviewProps {
  mode: Mode
  onChooseMode: (mode: Mode, focusTab?: boolean) => void
  pendingTabFocus: RefObject<boolean>
  source: { url: string; name: string } | null
  video: RefObject<HTMLVideoElement | null>
  detections: Detection[]
  selected: number | null
  select: (id: number) => void
  annotated: boolean
  changeView: (annotated: boolean) => void
  upload: (file: File) => void
  draggingFile: boolean
  busy: boolean
  cameraState: 'idle' | 'starting' | 'live'
  cameraAction: () => void
  playback: {
    time: number
    duration: number
    playing: boolean
    onTime: (time: number) => void
    onDuration: (duration: number) => void
    onPlaying: (playing: boolean) => void
    toggle: () => void
  }
  onMediaError: () => void
}

export function InspectionPreview(props: PreviewProps) {
  const { mode, onChooseMode, pendingTabFocus, source, video, busy, cameraState, playback } = props
  const stage = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [media, setMedia] = useState<{ identity: string; width: number; height: number } | null>(null)
  const webcam = mode === 'webcam'
  const live = cameraState === 'live'
  const active = webcam ? live : source !== null
  const identity = source?.url ?? mode

  useEffect(() => {
    if (pendingTabFocus.current) {
      pendingTabFocus.current = false
      const activeIndex = modes.findIndex((entry) => entry.id === mode)
      tabs.current[activeIndex]?.focus()
    }
  }, [mode, pendingTabFocus])

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % modes.length; break
      case 'ArrowLeft': next = (index + modes.length - 1) % modes.length; break
      case 'Home': next = 0; break
      case 'End': next = modes.length - 1; break
      default: return
    }
    event.preventDefault()
    onChooseMode(modes[next].id, true)
  }

  useEffect(() => {
    if (!stage.current) return
    const observer = new ResizeObserver(([entry]) => setViewport({
      width: entry.contentRect.width, height: entry.contentRect.height,
    }))
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [])

  const ratio = media?.identity === identity ? media.width / media.height : 0
  const overlayWidth = Math.min(viewport.width, viewport.height * ratio)
  const overlayHeight = ratio ? overlayWidth / ratio : 0

  function videoSize(event: SyntheticEvent<HTMLVideoElement>) {
    const element = event.currentTarget
    if (element.videoWidth && element.videoHeight) {
      setMedia({ identity, width: element.videoWidth, height: element.videoHeight })
    }
    if (!webcam && Number.isFinite(element.duration)) playback.onDuration(element.duration)
  }

  const inputName = mode === 'image' ? 'image' : 'video'
  const EmptyIcon = mode === 'image' ? ImagePlus : mode === 'video' ? Video : Camera

  return (
    <section className="preview-card surface" aria-labelledby="preview-title">
      <header className="preview-header flex flex-wrap items-center justify-between gap-2.5">
        <div className="preview-heading flex min-w-0 items-center">
          <h2 id="preview-title">Inspection preview</h2>
          {source && <span className="source-name truncate" title={source.name}>{source.name}</span>}
          {live && webcam && <span className="source-name live-label"><span aria-hidden="true" />Live camera</span>}
        </div>
        <div className="preview-actions flex items-center gap-2.5">
          <div id="inspection-input" className="mode-tabs inline-grid grid-cols-3" role="tablist"
            aria-label="Inspection input" tabIndex={-1}>
            {modes.map(({ id, label, icon: Icon }, index) => (
              <button
                key={id}
                type="button"
                className="mode-tab flex items-center justify-center"
                role="tab"
                aria-selected={id === mode}
                aria-controls="inspection-panel"
                id={'tab-' + id}
                tabIndex={id === mode ? 0 : -1}
                ref={(button) => { tabs.current[index] = button }}
                onClick={() => onChooseMode(id)}
                onKeyDown={(event) => moveTab(event, index)}
              >
                <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
          {webcam ? (
            <button className="primary-action" type="button" onClick={props.cameraAction}>
              {cameraState === 'idle' ? <Camera size={18} /> : <Square size={16} />}
              <span>{cameraState === 'idle' ? 'Start camera' : 'Stop camera'}</span>
            </button>
          ) : (
            <>
              <input
                ref={picker}
                className="sr-only"
                type="file"
                aria-label={'Upload ' + inputName}
                tabIndex={-1}
                accept={uploadTypes[mode]}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) props.upload(file)
                }}
              />
              <button type="button" className="primary-action" onClick={() => picker.current?.click()}>
                <Upload size={18} aria-hidden="true" /><span>Upload {inputName}</span>
              </button>
            </>
          )}
        </div>
      </header>

      <div className="inspection-stage" ref={stage}>
        {mode === 'image' && source && (
          <img key={source.url} src={source.url} className="inspection-media" alt="Weld under inspection"
            onLoad={(event) => {
              const image = event.currentTarget
              setMedia({ identity, width: image.naturalWidth, height: image.naturalHeight })
            }}
            onError={props.onMediaError} />
        )}
        {(mode === 'video' && source || webcam) && (
          <video
            key={identity}
            ref={video}
            className="inspection-media"
            style={{ visibility: active ? 'visible' : 'hidden' }}
            src={webcam ? undefined : source?.url}
            aria-label={webcam ? 'Live camera preview' : 'Weld video preview'}
            playsInline
            muted
            preload="metadata"
            onLoadedMetadata={videoSize}
            onDurationChange={videoSize}
            onResize={videoSize}
            onTimeUpdate={(event) => { if (!webcam) playback.onTime(event.currentTarget.currentTime) }}
            onSeeked={(event) => { if (!webcam) playback.onTime(event.currentTarget.currentTime) }}
            onPlay={() => { if (!webcam) playback.onPlaying(true) }}
            onPause={() => { if (!webcam) playback.onPlaying(false) }}
            onEnded={() => { if (!webcam) playback.onPlaying(false) }}
            onError={webcam ? undefined : props.onMediaError}
          />
        )}
        {!active && (
          <div className="stage-empty">
            <span className="empty-icon"><EmptyIcon size={29} strokeWidth={1.6} aria-hidden="true" /></span>
            <p>{webcam ? cameraState === 'starting' ? 'Starting camera…' : 'Camera is off' : 'Drop a ' + inputName + ' here'}</p>
            <span>{webcam
              ? 'Use Start camera to inspect a live feed.'
              : mode === 'image' ? 'JPEG, PNG, or WebP · up to 12 MB' : 'MP4, MOV, or WebM · up to 64 MB'}</span>
          </div>
        )}
        {active && props.annotated && overlayWidth > 0 && (
          <div className="box-layer" style={{ width: overlayWidth, height: overlayHeight }} aria-label="Detection bounding boxes">
            {props.detections.map((detection, index) => {
              const [left, top, right, bottom] = detection.box
              const selected = detection.id === props.selected
              const placeInside = top < 0.09
              const style = {
                left: left * 100 + '%', top: top * 100 + '%',
                width: (right - left) * 100 + '%', height: (bottom - top) * 100 + '%',
                zIndex: selected ? props.detections.length + 1 : props.detections.length - index,
              } satisfies CSSProperties
              return (
                <button
                  key={detection.id}
                  type="button"
                  className="detection-box"
                  style={style}
                  data-tone={tones[detection.label]}
                  data-selected={selected}
                  aria-pressed={selected}
                  aria-label={'Bounding box: ' + detection.label + ', ' + percent(detection.confidence)}
                  onClick={() => props.select(detection.id)}
                >
                  <span className="box-label" data-inside={placeInside} data-right={left > 0.57} aria-hidden="true">
                    {detection.label} {percent(detection.confidence)}
                  </span>
                </button>
              )
            })}
          </div>
        )}
        {active && (
          <div className="view-switch glass flex" role="group" aria-label="Preview view">
            <button type="button" aria-pressed={!props.annotated} onClick={() => props.changeView(false)}>Original</button>
            <button type="button" aria-pressed={props.annotated} onClick={() => props.changeView(true)}>Annotated</button>
          </div>
        )}
        {props.draggingFile && (
          <div className="drop-indicator"><Upload size={24} aria-hidden="true" />Drop one image or video to inspect</div>
        )}
      </div>

      {mode === 'video' && source && (
        <div className="video-controls flex items-center gap-3">
          <button type="button" className="video-play" aria-label={playback.playing ? 'Pause video' : 'Play video'}
            disabled={busy || playback.duration <= 0} onClick={playback.toggle}>
            {playback.playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          </button>
          <input type="range" min={0} max={playback.duration || 1} step={0.01}
            aria-label="Video position" aria-valuetext={clock(playback.time)}
            value={Math.min(playback.time, playback.duration)} disabled={busy || playback.duration <= 0}
            onChange={(event) => {
              if (video.current) {
                video.current.currentTime = event.currentTarget.valueAsNumber
                playback.onTime(event.currentTarget.valueAsNumber)
              }
            }} />
          <span className="video-clock">{clock(playback.time)} / {clock(playback.duration)}</span>
        </div>
      )}
    </section>
  )
}

function clock(seconds: number) {
  const rounded = Math.floor(seconds)
  return Math.floor(rounded / 60) + ':' + (rounded % 60).toString().padStart(2, '0')
}
