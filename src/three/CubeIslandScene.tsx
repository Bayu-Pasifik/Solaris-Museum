import { Suspense, useEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, useGLTF } from '@react-three/drei'
import { useShared } from './shared'
import {
  Euler,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Vector3,
  type InstancedMesh,
  type Mesh,
  type Object3D,
} from 'three'
import islandUrl from '../assets/cubes/island.glb?url'
import type { Character } from '../lib/characters'
import { EXIT, FLOOR, heightAt, isClear, LAYOUT, onLand, type Cube } from '../lib/cubes'
import type { Insets } from '../lib/insets'
import { gateAhead, type Mode, type Roam } from '../lib/roam'
import type { Room } from '../lib/rooms'
import CubeCritter, { type Places } from './CubeCritter'
import Optional from './Optional'
import Portal from './Portal'
import Roamer from './Roamer'

const LOBBY: Room = { name: 'Lobby', description: '', color: '#8ad8ff', path: '/' }
const noop = () => {}
const noRaycast = () => null

type Places3 = [number, number, number, number, number]

/** The meshes of one thing of the model. A thing of several colors has one for each. */
function meshesOf(thing: Object3D | undefined) {
  const found: Mesh[] = []
  thing?.traverse((object) => {
    if ((object as Mesh).isMesh) found.push(object as Mesh)
  })
  return found
}

/** All copies of one mesh, drawn at once. */
function Copies({ mesh, places }: { mesh: Mesh; places: Places3[] }) {
  const copies = useRef<InstancedMesh>(null)

  useEffect(() => {
    const group = copies.current
    if (!group) return
    const matrix = new Matrix4()
    const turn = new Quaternion()
    mesh.updateWorldMatrix(true, false)
    places.forEach(([x, y, z, yaw, size], index) => {
      matrix.compose(
        new Vector3(x, y, z),
        turn.setFromEuler(new Euler(0, yaw, 0)),
        new Vector3(size, size, size),
      )
      group.setMatrixAt(index, matrix.multiply(mesh.matrixWorld))
    })
    group.instanceMatrix.needsUpdate = true
    group.computeBoundingSphere()
  }, [mesh, places])

  return (
    <instancedMesh
      ref={copies}
      args={[mesh.geometry, mesh.material, places.length]}
      raycast={noRaycast}
    />
  )
}

/** The island itself and everything that stands on and around it. */
function Island() {
  const { scene } = useGLTF(islandUrl, false, true)
  useShared(islandUrl, scene)
  const things = useMemo(
    () =>
      Object.entries(LAYOUT.props as unknown as Record<string, Places3[]>).flatMap(
        ([name, places]) =>
          meshesOf(scene.getObjectByName(`cube_${name}`)).map((mesh) => ({ mesh, places })),
      ),
    [scene],
  )

  return (
    <>
      {['island', 'track', 'path', 'sea'].map((name) => {
        const part = scene.getObjectByName(`cube_${name}`)
        return part && <primitive key={name} object={part} />
      })}
      {things.map(({ mesh, places }) => (
        <Copies key={mesh.uuid} mesh={mesh} places={places} />
      ))}
    </>
  )
}

/** The view from above: where the camera is and what it looks at. */
const HOME = { eye: new Vector3(0, 31, 44), look: new Vector3(0, 0, 3) }
/** Seconds that the camera flies to a cube, or back. */
const FLIGHT = 1.4

/** The camera of the visitor who does not walk. It flies to a cube that is chosen. */
function Overview({
  places,
  picked,
  insets,
}: {
  places: RefObject<Places>
  picked?: string
  insets: Insets
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const flight = useRef(0)

  // A walker leaves the camera low and wide.
  useEffect(() => {
    camera.position.copy(HOME.eye)
    controls.current?.target.copy(HOME.look)
  }, [camera])

  useEffect(() => {
    flight.current = FLIGHT
  }, [picked])

  useFrame((_, delta) => {
    if (!(camera instanceof PerspectiveCamera) || !controls.current) return
    const tall = size.height > size.width
    camera.fov = tall ? 62 : 42
    camera.setViewOffset(
      size.width,
      size.height,
      insets.right / 2,
      (insets.bottom - insets.top) / 2,
      size.width,
      size.height,
    )

    const target = controls.current.target
    const cube = picked ? places.current.get(picked) : undefined
    const ease = 1 - Math.exp(-5 * Math.min(delta, 0.05))
    if (cube) {
      const look = new Vector3(cube.x, heightAt(cube.x, cube.z) + 0.6, cube.z)
      if (flight.current > 0) {
        // Close to the cube, from the side that the camera is on already.
        const side = camera.position.clone().sub(target).setY(0).normalize()
        const eye = look.clone().addScaledVector(side, 5.5)
        eye.y += 2.4
        camera.position.lerp(eye, ease)
        target.lerp(look, ease)
      }
    } else if (flight.current > 0) {
      camera.position.lerp(HOME.eye, ease)
      target.lerp(HOME.look, ease)
    }
    flight.current -= delta
    controls.current.update()
  })

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      minDistance={4}
      maxDistance={85}
      maxPolarAngle={1.42}
      onStart={() => {
        // The visitor takes the camera over.
        flight.current = 0
      }}
    />
  )
}

/** Where the cubes sit when the visitor comes: spread over the whole island. */
function seats(count: number) {
  return Array.from({ length: count }, (_, index) => {
    for (let attempt = 0; ; attempt++) {
      const radius = Math.sqrt((index + 0.5) / count) * 23 + attempt * 0.4
      const angle = index * 2.39996 + attempt * 0.35
      const x = Math.cos(angle) * radius
      const z = Math.sin(angle) * radius
      if (attempt > 40 || (onLand(x, z, 2) && isClear(x, z, 0.8))) return { x, z }
    }
  })
}

type Props = {
  cubes: Cube[]
  mode: Mode
  roam: RefObject<Roam>
  hero?: Character
  insets: Insets
  places: RefObject<Places>
  /** The chosen cube, seen from above. */
  picked?: string
  onPick: (id: string) => void
  /** Tells whether the way out is near. */
  onPlace: (exit: boolean) => void
  onExit: () => void
}

/** Cube Island: a big island in the sea, where the cubes of the Cubie Derby hop about. */
export default function CubeIslandScene({
  cubes,
  mode,
  roam,
  hero,
  insets,
  places,
  picked,
  onPick,
  onPlace,
  onExit,
}: Props) {
  const walking = mode !== 'tour'
  const visitor = useRef<{ x: number; z: number }>(undefined)
  const told = useRef(false)
  const seat = useMemo(() => seats(cubes.length), [cubes.length])

  useEffect(() => {
    if (!walking) visitor.current = undefined
  }, [walking])

  const onFrame: Parameters<typeof Roamer>[0]['onFrame'] = (pose, entered) => {
    visitor.current = pose
    const exit = gateAhead(pose.x, pose.z, FLOOR.gates) !== undefined
    if (told.current !== exit) {
      told.current = exit
      onPlace(exit)
    }
    if (entered !== undefined) onExit()
  }

  return (
    <>
      <color attach="background" args={['#bfe8ff']} />
      <fog attach="fog" args={['#cdeeff', 70, 230]} />
      <hemisphereLight args={['#fff7ea', '#8fc7b4', 1.9]} />
      <directionalLight color="#ffe9c4" position={[-14, 22, 12]} intensity={1.6} />

      <Suspense fallback={null}>
        <Island />
      </Suspense>

      {cubes.map((cube, index) => (
        // Each cube has its own boundary, so they appear one by one as they load.
        <Optional key={cube.id}>
          <Suspense fallback={null}>
            <CubeCritter
              cube={cube}
              at={seat[index]}
              places={places}
              visitor={visitor}
              picked={!walking && picked === cube.id}
              onPick={onPick}
            />
          </Suspense>
        </Optional>
      ))}

      <Portal
        room={LOBBY}
        position={EXIT.position}
        turn={EXIT.turn}
        scale={1}
        active={false}
        onHover={noop}
        onClick={(event) => {
          event.stopPropagation()
          if (event.delta <= 6) onExit()
        }}
      />

      {walking ? (
        <Roamer
          roam={roam}
          third={mode === 'third'}
          hero={hero}
          floor={FLOOR}
          insets={insets}
          onFrame={onFrame}
        />
      ) : (
        <Overview places={places} picked={picked} insets={insets} />
      )}
    </>
  )
}
