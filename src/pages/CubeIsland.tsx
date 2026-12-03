import { Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Canvas } from '@react-three/fiber'
import { Link, useNavigate, useParams } from 'react-router'
import { assetUrl, useCharacters } from '../lib/characters'
import { spotAt, START, useCubes } from '../lib/cubes'
import { center, useInsets } from '../lib/insets'
import type { Mode, Roam } from '../lib/roam'
import { useTitle } from '../lib/title'
import { useWalkChoice } from '../lib/walkChoice'
import { wheel } from '../lib/wheel'
import Disclaimer from '../components/Disclaimer'
import LoadingOverlay from '../components/LoadingOverlay'
import ModeSwitch from '../components/ModeSwitch'
import SceneBoundary from '../components/SceneBoundary'
import SearchButton from '../components/SearchButton'
import SoundButton from '../components/SoundButton'
import { lookAround, Stick, useWalkKeys } from '../components/WalkControls'
import type { Places } from '../three/CubeCritter'
import CubeIslandScene from '../three/CubeIslandScene'
import Adaptive from '../three/Adaptive'

/** Cube Island: the island where the cubes hop about, seen from above or walked over. */
export default function CubeIsland() {
  const { id } = useParams()
  const navigate = useNavigate()
  const state = useCubes()
  const cubes = state.status === 'ready' ? state.data : []
  const current = cubes.find((cube) => cube.id === id)
  useTitle(current?.name ?? 'Cube Island')

  const characters = useCharacters()
  const walk = useWalkChoice(characters.status === 'ready' ? characters.data : [])
  const walking = walk.mode !== 'tour'
  const third = walk.mode === 'third'

  const [start] = useState<Roam>(() => ({ ...START, keys: new Set<string>(), stick: { x: 0, y: 0 } }))
  const roam = useRef(start)
  const places = useRef<Places>(new Map())
  const [atExit, setAtExit] = useState(false)
  const { insets, setTop, setBottom } = useInsets()

  const leave = useCallback(() => navigate('/'), [navigate])
  const close = useCallback(() => navigate('/cubes', { replace: true }), [navigate])

  /** Brings a walker to a cube. From above, the camera flies to it by itself. */
  const show = (next: string) => {
    const at = places.current.get(next)
    // A cube in the air is visited where it lands.
    if (walking && at) Object.assign(roam.current, spotAt(at.toX, at.toZ, third))
    navigate(`/cubes/${next}`, { replace: true })
  }

  const use = useRef<() => void>(undefined)
  useEffect(() => {
    use.current = () => {
      if (atExit) leave()
    }
  })
  const onUse = useCallback(() => use.current?.(), [])
  useWalkKeys(roam, walking, onUse)

  useEffect(() => {
    if (!id) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, close])

  const choose = (next: { mode?: Mode; hero?: string }) => {
    roam.current.pitch = 0
    setAtExit(false)
    walk.choose(next)
  }

  return (
    <main className={`gallery open-hall lobby-hall${walking ? ' roaming' : ''}`}>
      <div
        className="backdrop sky"
        onPointerDown={(event) => {
          if (walking) lookAround(event, roam, third)
        }}
      >
        <SceneBoundary message="The 3D view failed to load.">
          {/* Clicking a cube is a mouse shortcut. The buttons below are for keyboard and screen readers. */}
          <Canvas
            flat
            aria-hidden="true"
            camera={{ position: [0, 31, 44], far: 600 }}
            dpr={[1, 1.5]}
          >
            <Adaptive max={1.5} />
            <Suspense fallback={null}>
              <CubeIslandScene
                cubes={cubes}
                mode={walk.mode}
                roam={roam}
                hero={walk.hero}
                insets={insets}
                places={places}
                picked={current?.id}
                onPick={show}
                onPlace={setAtExit}
                onExit={leave}
              />
            </Suspense>
          </Canvas>
          {/* The cubes load while the visitor looks around, so only the first loading is shown. */}
          <LoadingOverlay once />
        </SceneBoundary>
      </div>

      <header className="topbar" ref={setTop}>
        <Link to="/" className="pill">
          ← Lobby
        </Link>
        <div className="plate">
          <h1>Cube Island</h1>
          <p>{cubes.length} cubes</p>
        </div>
        <SearchButton />
        <SoundButton />
        <ModeSwitch walk={walk} onChoose={choose} still="From above" />
        {current && !walking && (
          <button type="button" className="pill" onClick={close}>
            Whole island
          </button>
        )}
      </header>

      <div className="viewport">
        {walking && <Stick roam={roam} />}
        {walking && atExit && (
          <button type="button" className="button enter" onClick={leave}>
            Exit to Lobby <kbd aria-hidden="true">E</kbd>
          </button>
        )}
        {state.status === 'error' && (
          <p className="notice" role="alert">
            Could not load the cubes ({state.message}). Check that data/cubes.json exists.
          </p>
        )}
      </div>

      <div ref={setBottom}>
        <nav className="strip" aria-label="Cubes">
          <p className="steer">
            {walking
              ? 'WASD or arrows to walk · Shift to run · drag to look · walk up to a cube to stop it'
              : 'Drag to turn · scroll to zoom · click a cube to visit it'}
          </p>
          <ul ref={wheel}>
            {cubes.map((cube) => (
              <li key={cube.id} ref={cube.id === current?.id ? center : undefined}>
                <button
                  type="button"
                  className="face"
                  title={cube.name}
                  aria-current={cube.id === current?.id ? 'location' : undefined}
                  onClick={() => show(cube.id)}
                  style={{ '--door': '#8ad8ff' } as CSSProperties}
                >
                  <span className="portrait">
                    <img src={assetUrl(cube.picture)} alt="" loading="lazy" />
                  </span>
                  <span className="name" lang="en">
                    {cube.name.replace(/ Cube$/, '')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <footer className="gallery-foot">
          <Disclaimer />
        </footer>
      </div>
    </main>
  )
}
