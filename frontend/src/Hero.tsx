import '@fontsource/beau-rivage/latin-400.css'
import { gsap } from 'gsap'
import { ArrowDown, Pause, Play } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useReveal } from './motion'
import { WeldComparison } from './WeldComparison'

const phrases = ['Image by image.', 'Frame by frame.', 'In real time.']

export function Hero({ draggingFile }: { draggingFile: boolean }) {
  const hero = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const atmosphere = useRef<HTMLDivElement>(null)
  const lightField = useRef<HTMLDivElement>(null)
  const pointerLight = useRef<HTMLDivElement>(null)
  const rotation = useRef<gsap.core.Timeline | null>(null)
  const pauseBackground = useRef<((paused: boolean) => void) | null>(null)
  const phraseRef = useRef<HTMLSpanElement>(null)
  const userPaused = useRef(false)
  const [paused, setPaused] = useState(false)
  const [phrase, setPhrase] = useState(phrases[0])
  useReveal(heading, 'heading')

  useLayoutEffect(() => {
    const motion = gsap.matchMedia(hero)
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const heroElement = hero.current
      const backdrop = atmosphere.current
      const field = lightField.current
      const glow = pointerLight.current
      const line = phraseRef.current
      if (!heroElement || !backdrop || !field || !glow || !line) return

      const drift = gsap.fromTo(field, { xPercent: -4, yPercent: -2, rotation: -5 }, {
        xPercent: 5, yPercent: 3, rotation: 5,
        duration: 11, repeat: -1, yoyo: true, ease: 'sine.inOut',
        paused: userPaused.current,
      })
      gsap.set(glow, {
        xPercent: -50, yPercent: -50,
        x: backdrop.clientWidth * 0.55, y: backdrop.clientHeight * 0.48, opacity: 0.25,
      })
      const moveX = gsap.quickTo(glow, 'x', { duration: 0.75, ease: 'power3.out' })
      const moveY = gsap.quickTo(glow, 'y', { duration: 0.75, ease: 'power3.out' })
      const shine = gsap.quickTo(glow, 'opacity', { duration: 0.5, ease: 'power2.out' })
      let backdropVisible = true
      const observer = new IntersectionObserver(([entry]) => {
        backdropVisible = entry.isIntersecting
        drift.paused(userPaused.current || !backdropVisible)
      })
      observer.observe(heroElement)

      function followPointer(event: PointerEvent) {
        if (userPaused.current || event.pointerType === 'touch' || !backdrop) return
        const bounds = backdrop.getBoundingClientRect()
        moveX(event.clientX - bounds.left)
        moveY(event.clientY - bounds.top)
        shine(0.9)
      }

      function restPointer() {
        if (userPaused.current || !backdrop) return
        moveX(backdrop.clientWidth * 0.55)
        moveY(backdrop.clientHeight * 0.48)
        shine(0.25)
      }

      heroElement.addEventListener('pointermove', followPointer)
      heroElement.addEventListener('pointerleave', restPointer)
      pauseBackground.current = (stop) => {
        drift.paused(stop || !backdropVisible)
        if (stop) {
          moveX.tween.pause()
          moveY.tween.pause()
          shine.tween.pause()
        }
      }

      const cycle = gsap.timeline({ repeat: -1, paused: userPaused.current })
      rotation.current = cycle
      phrases.forEach((_, index) => {
        cycle
          .to(line, { autoAlpha: 0, yPercent: -32, duration: 0.25, ease: 'power2.in' }, '+=2.2')
          .call(() => setPhrase(phrases[(index + 1) % phrases.length]))
          .fromTo(line, { autoAlpha: 0, yPercent: 34 }, {
            autoAlpha: 1, yPercent: 0, duration: 0.4, ease: 'power3.out', immediateRender: false,
          })
      })
      gsap.from('[data-hero-detail]', {
        opacity: 0, y: 13, duration: 0.55, delay: 0.18, stagger: 0.08,
        ease: 'power2.out', clearProps: 'transform,opacity',
      })
      gsap.from('[data-hero-art]', {
        opacity: 0, y: 16, duration: 0.85, delay: 0.12, ease: 'power2.out', clearProps: 'transform,opacity',
      })
      return () => {
        heroElement.removeEventListener('pointermove', followPointer)
        heroElement.removeEventListener('pointerleave', restPointer)
        observer.disconnect()
        rotation.current = null
        pauseBackground.current = null
      }
    })
    return () => motion.revert()
  }, [])

  function toggleAnimation() {
    if (!rotation.current) return
    const nextPaused = !rotation.current.paused()
    userPaused.current = nextPaused
    rotation.current.paused(nextPaused)
    pauseBackground.current?.(nextPaused)
    setPaused(nextPaused)
  }

  return (
    <section className="hero" ref={hero} aria-labelledby="title">
      <div className="hero-atmosphere" aria-hidden="true" ref={atmosphere}>
        <div className="hero-light-field" ref={lightField} />
        <div className="hero-pointer-light" ref={pointerLight} />
      </div>
      <div className="hero-copy">
        <h1 id="title" ref={heading}>
          <span className="hero-main"><span data-word>Inspect</span>{' '}<span data-word>welds.</span></span>
          <span className="hero-phrases" aria-hidden="true">
            <span ref={phraseRef} data-hero-phrase>{phrase}</span>
          </span>
        </h1>
        <p className="hero-summary" data-hero-detail>Inspect welds in images, videos, or live camera feeds.</p>
        <div className="hero-actions flex items-center gap-2.5" data-hero-detail>
          <a className="hero-action inline-flex items-center gap-3" href="#inspection-input">
            Start inspection <ArrowDown size={19} aria-hidden="true" />
          </a>
          <button className="hero-motion" type="button" aria-label={paused ? 'Play hero animation' : 'Pause hero animation'}
            title={paused ? 'Play hero animation' : 'Pause hero animation'} onClick={toggleAnimation}>
            {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
          </button>
        </div>
        <p className="hero-drop" data-hero-detail data-dragging={draggingFile}>
          {draggingFile ? 'Release to inspect the file.' : 'Drop an image or video anywhere.'}
        </p>
      </div>
      <WeldComparison />
    </section>
  )
}
