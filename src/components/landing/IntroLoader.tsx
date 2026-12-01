import { Suspense, useEffect, useRef, type RefObject } from 'react'
import { Canvas } from '@react-three/fiber'
import type { Character } from '../../lib/characters'
import type { ElementTheme } from '../../lib/elements'
import { gsap, useGSAP } from '../../lib/gsap'
import SceneBoundary from '../SceneBoundary'
import Crystal, { CHARGE, FLIGHT, type Clock } from './Crystal'

/** One broken crystal per element, written by scripts/build-loader.py. */
const crystals = import.meta.glob('../../assets/loader/*.glb', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

/** How far the animated art of the opening is, written by the one who loads it. */
export type ArtLoad = {
  /** From 0 to 1. */
  progress: number
  /** The art plays, or has failed; either way there is nothing more to wait for. */
  settled: boolean
}

/** The crystal takes at least this many seconds, so it can be seen coming together. */
const SHORTEST = 2.4
/** Seconds that the finished crystal is shown. */
const HOLD = 0.35

type Props = {
  character: Character
  theme: ElementTheme
  load: RefObject<ArtLoad>
  /** The page behind the loader starts to show. */
  onReveal: () => void
  /** The loader is no longer to be seen. */
  onDone: () => void
}

/** The loading screen over the whole page, while the animated art of the opening arrives. */
export default function IntroLoader({ character, theme, load, onReveal, onDone }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const percent = useRef<HTMLElement>(null)
  const clock = useRef<Clock>({ shown: 0, burst: -1 })
  /** When the burst begins, in the time of the browser. */
  const burstAt = useRef<number | null>(null)
  const url = crystals[`../../assets/loader/${character.element.toLowerCase()}.glb`]
  const { contextSafe } = useGSAP({ scope: root })

  /** A window opens in the middle of the loader, and the page shows through it. */
  const open = contextSafe(() => {
    gsap
      .timeline()
      .to('.lp-intro-text, .lp-intro-skip', { autoAlpha: 0, y: 20, duration: 0.25 })
      .fromTo('.lp-intro-flash', { opacity: 0.9 }, { opacity: 0, duration: 0.7 }, 0)
      .to(root.current, { '--hole': '130vmax', duration: 0.95, ease: 'power2.in' }, 0)
  })

  useEffect(() => {
    let frame = 0
    const start = performance.now()
    let before = start
    let opened = false
    const tick = (now: number) => {
      // Time of the clock, so a slow device does not wait longer than a fast one.
      const waited = Math.max(0, (now - start) / 1000)
      // One step stays small, so the pieces do not jump after a hidden tab returns.
      const passed = Math.min(0.4, Math.max(0, (now - before) / 1000))
      before = now
      const state = clock.current
      const real = load.current.settled ? 1 : Math.min(0.97, load.current.progress)
      // It follows what has arrived, but never in a jump.
      const target = Math.min(real, waited / SHORTEST)
      state.shown += Math.min(Math.max(0, target - state.shown), passed * 0.8)
      if (burstAt.current === null && state.shown > 0.999) burstAt.current = now + HOLD * 1000
      state.burst = burstAt.current === null ? -1 : (now - burstAt.current) / 1000
      if (percent.current) percent.current.textContent = `${Math.round(state.shown * 100)}%`
      if (!opened && state.burst >= CHARGE) {
        opened = true
        open()
        onReveal()
      }
      if (state.burst >= CHARGE + FLIGHT) return onDone()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // "open" is new in every render, and does the same every time.
  }, [load, onReveal, onDone])

  /** Goes straight to the burst; the art keeps loading behind the page. */
  const skip = () => {
    clock.current.shown = 1
    burstAt.current = performance.now()
  }

  return (
    <div className="lp-intro-screen" ref={root}>
      <div className="lp-intro-back" />
      <i className="lp-intro-flash" />
      <div className="lp-intro-scene" aria-hidden="true">
        <SceneBoundary message="">
          <Canvas camera={{ position: [0, 0, 7], fov: 40 }} dpr={[1, 1.75]}>
            <ambientLight intensity={0.55} />
            <directionalLight position={[2, 3, 5]} intensity={1.8} />
            <pointLight position={[4, -1, 2]} intensity={40} color={theme.accent} />
            <pointLight position={[-4, 2, 1]} intensity={20} color={theme.pale} />
            <Suspense fallback={null}>
              {url && <Crystal url={url} theme={theme} clock={clock} />}
            </Suspense>
          </Canvas>
        </SceneBoundary>
      </div>
      <div className="lp-intro-text">
        <b ref={percent} aria-hidden="true">
          0%
        </b>
        <p role="status">
          Waking <span lang="en">{character.name}</span>
        </p>
      </div>
      <button type="button" className="pill lp-intro-skip" onClick={skip}>
        Skip
      </button>
    </div>
  )
}
