import { Camera, Image, ScanLine, Video } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from 'react'
import { errorMessage, getHealth, type Mode, type ModelStatus } from './api'
import { Hero } from './Hero'
import { getUploadMode } from './useUpload'
import { Workbench } from './Workbench'

const modes = [
  { id: 'image', label: 'Image', icon: Image },
  { id: 'video', label: 'Video', icon: Video },
  { id: 'webcam', label: 'Webcam', icon: Camera },
] as const

export function App() {
  const [mode, setMode] = useState<Mode>('image')
  const [health, setHealth] = useState<ModelStatus | null>(null)
  const [threshold, setThreshold] = useState(25)
  const [draggingFile, setDraggingFile] = useState(false)
  const [droppedFile, setDroppedFile] = useState<File | null>(null)
  const [dropError, setDropError] = useState('')
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal).then(setHealth).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setHealth({ ready: false, device: null, message: errorMessage(error) })
      }
    })
    return () => controller.abort()
  }, [])

  const receiveDrop = useEffectEvent((files: FileList) => {
    if (files.length !== 1) {
      if (files.length > 1) setDropError('Drop one image or video at a time.')
      return
    }
    const file = files[0]
    const uploadMode = getUploadMode(file)
    if (!uploadMode) {
      setDropError('Choose a JPEG, PNG, or WebP image, or an MP4, MOV, or WebM video.')
      return
    }
    setDropError('')
    setMode(uploadMode)
    setDroppedFile(file)
  })

  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files')

    function enter(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth += 1
      if (depth === 1) setDraggingFile(true)
    }

    function over(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }

    function leave(event: DragEvent) {
      if (!hasFiles(event) && depth === 0) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDraggingFile(false)
    }

    function drop(event: DragEvent) {
      const files = event.dataTransfer?.files
      if (!files?.length && !hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDraggingFile(false)
      if (files?.length) receiveDrop(files)
    }

    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  function chooseMode(next: Mode) {
    setDroppedFile(null)
    setDropError('')
    setMode(next)
  }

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
    chooseMode(modes[next].id)
    tabs.current[next]?.focus()
  }

  return (
    <>
      <a className="skip-link" href="#inspection-panel">Skip to inspection</a>
      <header className="topbar glass flex items-center justify-between gap-3">
        <div className="wordmark flex items-center gap-2.5">
          <ScanLine aria-hidden="true" strokeWidth={2.35} />
          <span>WeldScope</span>
        </div>
        <div className="model-status flex items-center gap-2" role="status">
          <span className="model-dot" data-ready={health?.ready} aria-hidden="true" />
          {health === null ? 'Checking model…' : health.ready ? 'Model ready' : 'Model unavailable'}
        </div>
      </header>
      <main className="shell">
        <Hero draggingFile={draggingFile} />
        <div id="inspection-input" className="mode-tabs glass inline-grid grid-cols-3" role="tablist"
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
              onClick={() => chooseMode(id)}
              onKeyDown={(event) => moveTab(event, index)}
            >
              <Icon size={23} strokeWidth={1.75} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        {health?.message && !health.ready && <p className="model-message" role="alert">{health.message}</p>}
        {dropError && <p className="error-line drop-error" role="alert">{dropError}</p>}
        <Workbench key={mode} mode={mode} threshold={threshold} setThreshold={setThreshold}
          draggingFile={draggingFile} droppedFile={droppedFile} />
      </main>
    </>
  )
}
