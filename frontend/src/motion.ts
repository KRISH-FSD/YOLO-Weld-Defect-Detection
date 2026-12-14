import { gsap } from 'gsap'
import { useLayoutEffect, type RefObject } from 'react'

export function useReveal(ref: RefObject<HTMLElement | null>, kind: 'heading' | 'panel' | 'result') {
  useLayoutEffect(() => {
    if (!ref.current) return
    const motion = gsap.matchMedia()
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const target = kind === 'heading' ? ref.current!.querySelectorAll('[data-word]') : ref.current
      gsap.from(target, {
        opacity: kind === 'heading' ? 0 : 0.65,
        y: kind === 'heading' ? 14 : 5,
        filter: kind === 'heading' ? 'blur(12px)' : 'blur(4px)',
        duration: kind === 'heading' ? 0.6 : 0.28,
        stagger: kind === 'heading' ? 0.1 : 0,
        ease: 'power2.out',
        clearProps: 'transform,opacity,filter',
      })
    })
    return () => motion.revert()
  }, [ref, kind])
}

export function useSelectionFlash(ref: RefObject<HTMLElement | null>, selectionVersion: number) {
  useLayoutEffect(() => {
    if (!ref.current || selectionVersion === 0) return
    const motion = gsap.matchMedia()
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const selection = ref.current!.querySelectorAll('[data-selected="true"]')
      if (selection.length) {
        gsap.fromTo(selection, { '--selection-flash': 0.78 }, {
          '--selection-flash': 0, duration: 0.48, ease: 'power2.out', clearProps: '--selection-flash',
        })
      }
    })
    return () => motion.revert()
  }, [ref, selectionVersion])
}
