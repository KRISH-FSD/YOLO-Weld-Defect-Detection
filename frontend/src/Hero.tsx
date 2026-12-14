import '@fontsource/poppins/700.css'
import { gsap } from 'gsap'
import { ArrowDown } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { SmoothLinesField } from './SmoothLinesField'
import { useReveal } from './motion'

const phrases = ['Image by image.', 'Frame by frame.', 'In real time.']

export function Hero({ draggingFile }: { draggingFile: boolean }) {
  const hero = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const pointerLight = useRef<HTMLDivElement>(null)
  const phraseRef = useRef<HTMLSpanElement>(null)
  const [phrase, setPhrase] = useState(phrases[0])
  useReveal(heading, 'heading')

  useLayoutEffect(() => {
    const motion = gsap.matchMedia(hero)
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const heroElement = hero.current
      const glow = pointerLight.current
      const line = phraseRef.current
      if (!heroElement || !glow || !line) return

      gsap.set(glow, {
        xPercent: -50,
        yPercent: -50,
        x: heroElement.clientWidth * 0.5,
        y: heroElement.clientHeight * 0.48,
        opacity: 0.22,
      })
      const moveX = gsap.quickTo(glow, 'x', { duration: 0.7, ease: 'power3.out' })
      const moveY = gsap.quickTo(glow, 'y', { duration: 0.7, ease: 'power3.out' })
      const shine = gsap.quickTo(glow, 'opacity', { duration: 0.5, ease: 'power2.out' })

      function followPointer(event: globalThis.PointerEvent) {
        if (event.pointerType === 'touch' || !heroElement) return
        const bounds = heroElement.getBoundingClientRect()
        moveX(event.clientX - bounds.left)
        moveY(event.clientY - bounds.top)
        shine(0.6)
      }

      function restPointer() {
        if (!heroElement) return
        moveX(heroElement.clientWidth * 0.5)
        moveY(heroElement.clientHeight * 0.48)
        shine(0.22)
      }

      heroElement.addEventListener('pointermove', followPointer)
      heroElement.addEventListener('pointerleave', restPointer)

      gsap.fromTo(line, { autoAlpha: 0, yPercent: 18, filter: 'blur(14px)' }, {
        autoAlpha: 1, yPercent: 0, filter: 'blur(0px)', duration: 0.75, delay: 0.14, ease: 'power3.out',
      })

      const cycle = gsap.timeline({ repeat: -1 })
      phrases.forEach((_, index) => {
        cycle
          .to(line, { autoAlpha: 0, yPercent: -18, filter: 'blur(14px)', duration: 0.42, ease: 'power2.inOut' }, '+=2.3')
          .call(() => setPhrase(phrases[(index + 1) % phrases.length]))
          .fromTo(line, { autoAlpha: 0, yPercent: 20, filter: 'blur(14px)' }, {
            autoAlpha: 1, yPercent: 0, filter: 'blur(0px)', duration: 0.62, ease: 'power3.out', immediateRender: false,
          })
      })

      gsap.from('[data-hero-detail]', {
        opacity: 0, y: 12, filter: 'blur(10px)', duration: 0.6, delay: 0.2, stagger: 0.1,
        ease: 'power2.out', clearProps: 'transform,opacity,filter',
      })

      return () => {
        heroElement.removeEventListener('pointermove', followPointer)
        heroElement.removeEventListener('pointerleave', restPointer)
      }
    })
    return () => motion.revert()
  }, [])

  function trackButtonHover(event: PointerEvent<HTMLAnchorElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty('--mx', `${event.clientX - bounds.left}px`)
    event.currentTarget.style.setProperty('--my', `${event.clientY - bounds.top}px`)
  }

  return (
    <section className="hero" ref={hero} aria-labelledby="title">
      <div className="hero-atmosphere" aria-hidden="true">
        <SmoothLinesField hostRef={hero} />
        <div className="hero-pointer-light" ref={pointerLight} />
      </div>
      <div className="hero-copy">
        <h1 id="title" ref={heading}>
          <span className="hero-main"><span data-word>Inspect</span>{' '}<span data-word>welds.</span></span>
          <span className="hero-phrases" aria-hidden="true">
            <span ref={phraseRef} data-hero-phrase>{phrase}</span>
          </span>
        </h1>
        <div className="hero-summary-card glass" data-hero-detail>
          <span className="hero-summary-dot" aria-hidden="true" />
          <p className="hero-summary">Inspect welds in images, videos, or live camera feeds.</p>
        </div>
        <div className="hero-actions flex items-center justify-center" data-hero-detail>
          <a
            className="hero-action inline-flex items-center gap-3"
            href="#inspection-input"
            onPointerMove={trackButtonHover}
          >
            <span>Start inspection</span>
            <ArrowDown size={19} aria-hidden="true" />
          </a>
        </div>
        <p className="hero-drop" data-hero-detail data-dragging={draggingFile}>
          {draggingFile ? 'Release to inspect the file.' : 'Drop an image or video anywhere.'}
        </p>
      </div>
    </section>
  )
}
