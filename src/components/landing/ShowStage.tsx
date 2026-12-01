import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { assetUrl, type Character } from '../../lib/characters'
import type { ElementTheme } from '../../lib/elements'
import { gsap, MOTION, SplitText, useGSAP } from '../../lib/gsap'
import { strike, ultimate } from '../../lib/sakuga'
import CharacterModel from '../../three/CharacterModel'
import Podium from '../../three/Podium'
import GameText from '../GameText'
import SceneBoundary from '../SceneBoundary'
import type { Step } from './steps'

/**
 * Moves the camera back for the burst, which takes the model high and far, and close again
 * for the other moves. The direction that the visitor has turned to stays.
 */
function Framing({ wide }: { wide: boolean }) {
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null
  useFrame(({ camera }, delta) => {
    const height = wide ? 0.95 : 0.66
    const reach = wide ? 5.6 : 3.5
    const ease = window.matchMedia(MOTION).matches ? 1 - Math.exp(-delta * 4) : 1
    const dx = camera.position.x
    const dy = camera.position.y - height
    const dz = camera.position.z
    const now = Math.hypot(dx, dy, dz)
    const scale = (now + (reach - now) * ease) / now
    camera.position.set(dx * scale, height + dy * scale, dz * scale)
    camera.lookAt(0, height, 0)
    controls?.target.set(0, height, 0)
    controls?.update()
  })
  return null
}

type Props = {
  character: Character
  theme: ElementTheme
  steps: Step[]
  index: number
  /** Whether the 3D scene is on the screen or close to it. */
  near: boolean
  /** Whether the visitor is on this slide, so the effects of the moves may play. */
  active: boolean
  onChoose: (index: number) => void
}

/** The model on its podium, which goes through its moves one step after another. */
export default function ShowStage({
  character,
  theme,
  steps,
  index,
  near,
  active,
  onChoose,
}: Props) {
  const show = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [clips, setClips] = useState<string[]>([])
  /** How many clips of the current step have ended. */
  const [ended, setEnded] = useState(0)
  const [counted, setCounted] = useState(index)
  const step = steps[index] ?? steps[0]
  if (counted !== index) {
    setCounted(index)
    setEnded(0)
  }

  const attacks = clips.filter((clip) => /^Attack\d+$/.test(clip)).sort()
  const burst = clips.find((clip) => clip.startsWith('Burst'))
  const idle = character.defaultAnimation ?? ''
  // The attacks follow one another round and round; the burst plays once.
  const animation =
    step.kind === 'attack' && attacks.length
      ? attacks[ended % attacks.length]
      : step.kind === 'burst' && burst && !ended
        ? burst
        : idle

  const onFinished = useCallback(() => setEnded((count) => count + 1), [])

  // The words of a step arrive when the step begins.
  useGSAP(
    () => {
      if (!window.matchMedia(MOTION).matches) return
      const q = gsap.utils.selector(show)
      const title = SplitText.create(q('.lp-info h3'), { type: 'lines', mask: 'lines' })
      gsap
        .timeline({ defaults: { ease: 'power4.out' } })
        .from(q('.lp-word'), { xPercent: 30, autoAlpha: 0, duration: 0.9 }, 0)
        .from(title.lines, { yPercent: 110, duration: 0.7, stagger: 0.08 }, 0.05)
        .from(
          q('.lp-info > :not(h3)'),
          { y: 24, autoAlpha: 0, duration: 0.5, stagger: 0.07 },
          0.15,
        )
      return () => title.revert()
    },
    { scope: show, dependencies: [index], revertOnUpdate: true },
  )

  const { contextSafe } = useGSAP({ scope: show })
  const hit = contextSafe(() => {
    const box = stage.current
    if (!box) return
    if (/^Attack\d+$/.test(animation)) strike(box, theme, ended + 1)
    if (animation !== burst) return
    ultimate(box, theme)
    if (!window.matchMedia(MOTION).matches) return
    gsap.fromTo(
      box,
      { x: -22 },
      { x: 0, duration: 0.7, ease: 'elastic.out(1.4, 0.18)', clearProps: 'transform' },
    )
    gsap.fromTo('.lp-flash', { opacity: 0.9 }, { opacity: 0, duration: 0.7, ease: 'power2.out' })
  })
  // Every move that starts gets its effect.
  useEffect(() => {
    if (active && clips.length) hit()
    // Only a new move counts, not a new render.
  }, [animation, ended, active])

  return (
    <section className="lp-slide lp-show" data-slide="show" ref={show} data-kind={step.kind}>
      <p className="lp-word" key={`word ${index}`} aria-hidden="true">
        {step.label}
      </p>

      <div className="lp-viewport" ref={stage}>
        {near && (
          <SceneBoundary message={`Model ${character.name} failed to load.`}>
            <Canvas flat camera={{ position: [0, 1, 3.9], fov: 35 }} dpr={[1, 2]}>
              <ambientLight intensity={0.8} />
              <directionalLight position={[2, 4, 3]} intensity={1.6} />
              <Podium theme={theme} />
              <Framing wide={step.kind === 'burst'} />
              <Suspense fallback={null}>
                <CharacterModel
                  url={assetUrl(character.model)}
                  animation={animation}
                  onClips={setClips}
                  onFinished={onFinished}
                />
              </Suspense>
              {/* No zoom, so the wheel keeps turning the pages. */}
              <OrbitControls
                makeDefault
                enablePan={false}
                enableZoom={false}
                maxPolarAngle={Math.PI / 1.9}
              />
            </Canvas>
            {/* Plain words: the effects of the loading bar would burst over other slides. */}
            {clips.length === 0 && <p className="lp-loading">Loading model…</p>}
          </SceneBoundary>
        )}
      </div>

      <div className="lp-info" key={`info ${index}`} data-scroll>
        {step.kind === 'ready' && (
          <>
            <p className="lp-kind">
              <span lang="en">
                {character.element} {character.weapon}
              </span>
            </p>
            <h3 lang="en">{character.name} takes the stage</h3>
            <p>Scroll to see the moves. Drag the model sideways to turn it.</p>
          </>
        )}
        {(step.kind === 'attack' || step.kind === 'burst') && (
          <>
            <p className="lp-kind">
              {step.skill.icon && <img src={assetUrl(step.skill.icon)} alt="" />}
              <span lang="en">{step.skill.type}</span>
            </p>
            <h3 lang="en">{step.skill.name}</h3>
            <p lang="en">{step.lead}</p>
            <details>
              <summary>Full description</summary>
              <GameText text={step.skill.description} />
            </details>
            {step.kind === 'burst' && burst && (
              // The wrapper arrives with the words: the button has a CSS transition of its own.
              <p>
                <button type="button" className="button" onClick={() => setEnded(0)}>
                  Burst again
                </button>
              </p>
            )}
          </>
        )}
        {step.kind === 'rest' && (
          <>
            <h3>The rest of the kit</h3>
            {step.skills.map((skill) => (
              <details key={`${skill.type} ${skill.name}`}>
                <summary>
                  {skill.icon && <img src={assetUrl(skill.icon)} alt="" />}
                  <span lang="en">
                    <small>{skill.type}</small>
                    {skill.name}
                  </span>
                </summary>
                <GameText text={skill.description} />
              </details>
            ))}
          </>
        )}
      </div>

      <div className="lp-steps" role="group" aria-label="Moves">
        {steps.map((item, number) => (
          <button
            key={item.kind}
            type="button"
            aria-pressed={number === index}
            onClick={() => onChoose(number)}
          >
            {item.label}
          </button>
        ))}
        <i
          className="lp-progress"
          style={{ transform: `scaleX(${(index + 1) / steps.length})` }}
          aria-hidden="true"
        />
      </div>
      <i className="lp-flash" aria-hidden="true" />
    </section>
  )
}
