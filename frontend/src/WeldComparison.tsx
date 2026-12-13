import { ArrowLeft, ArrowRight, Check, Hand, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { mountWeldScene } from './weldScene'

const examples = {
  good: { label: 'Good Weld', description: 'Even spacing and a consistent bead profile.', icon: Check },
  bad: { label: 'Bad Weld', description: 'Irregular bead with visible pits and spatter.', icon: TriangleAlert },
}

type SceneHandle = ReturnType<typeof mountWeldScene>

export function WeldComparison() {
  const [selected, setSelected] = useState<keyof typeof examples>('good')
  const [view, setView] = useState<'loading' | '3d' | 'image'>('loading')
  const host = useRef<HTMLDivElement>(null)
  const good = useRef<HTMLButtonElement>(null)
  const bad = useRef<HTMLButtonElement>(null)
  const scene = useRef<SceneHandle | null>(null)
  const active = examples[selected]

  useEffect(() => {
    let mounted = true
    void import('./weldScene')
      .then(({ mountWeldScene }) => {
        if (!mounted || !host.current || !good.current || !bad.current) return
        scene.current = mountWeldScene(host.current, [good.current, bad.current], () => setView('image'))
        setView('3d')
      })
      .catch(() => { if (mounted) setView('image') })
    return () => {
      mounted = false
      scene.current?.destroy()
      scene.current = null
    }
  }, [])

  return (
    <figure className="weld-comparison" aria-labelledby="weld-comparison-title" data-hero-art>
      <header className="comparison-header flex items-center justify-between gap-3">
        <h2 id="weld-comparison-title">Weld comparison</h2>
        <span>Example</span>
      </header>
      <div className="comparison-stage" data-view={view}>
        <img className="comparison-fallback" src="/weld-comparison.webp" alt="" width="1280" height="585" />
        <div className="comparison-canvas" ref={host} />
        {(['good', 'bad'] as const).map((type) => {
          const example = examples[type]
          return (
            <button
              className="comparison-box"
              data-quality={type}
              key={type}
              ref={type === 'good' ? good : bad}
              type="button"
              aria-label={example.label}
              aria-pressed={selected === type}
              onClick={() => setSelected(type)}
            >
              <span><example.icon size={13} aria-hidden="true" />{example.label}</span>
            </button>
          )
        })}
      </div>
      <figcaption className="comparison-caption">
        <p data-quality={selected} role="status"><active.icon size={17} aria-hidden="true" />{active.description}</p>
        {view === '3d' && (
          <div className="comparison-controls flex items-center">
            <span><Hand size={14} aria-hidden="true" />Drag to rotate</span>
            <button type="button" aria-label="Rotate sample left" title="Rotate sample left" onClick={() => scene.current?.rotate(-15)}>
              <ArrowLeft size={17} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Rotate sample right" title="Rotate sample right" onClick={() => scene.current?.rotate(15)}>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        )}
      </figcaption>
    </figure>
  )
}
