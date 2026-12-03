import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useShared } from './shared'
import {
  Color,
  DoubleSide,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  type Group,
  type InstancedMesh,
} from 'three'
import roadUrl from '../assets/loading/road.glb?url'
import { playPop } from '../lib/ambience'
import { END_SCALE, LAYOUT, ROAD_FROM, type Way } from '../lib/loading'
import type { Roam } from '../lib/roam'

const { road, pivots } = LAYOUT
const PIVOTS = pivots as unknown as Record<string, [number, number, number]>
const noRaycast = () => null
export const calm = () => Boolean(window.SakugaFX?.calm)
/** A number between 0 and 1 that is the same every time for "seed". */
export const hash = (seed: number) => {
  const value = Math.sin(seed * 91.7 + 13.1) * 43758.5453
  return value - Math.floor(value)
}

/** The meshes of the file, each with the material that the end of its name asks for. */
export function useRoadParts() {
  // Draco is off (models use Meshopt), so no decoder is fetched from a CDN.
  const { nodes, scene } = useGLTF(roadUrl, false, true)
  useShared(roadUrl, scene)

  const kit = useMemo(() => {
    const painted = { vertexColors: true, side: DoubleSide }
    return {
      lit: new MeshLambertMaterial({ ...painted, flatShading: true }),
      glow: new MeshBasicMaterial(painted),
      // The sky and the great ring in it stand behind the air.
      far: new MeshBasicMaterial({ ...painted, fog: false }),
      tints: new Map<string, MeshBasicMaterial>(),
    }
  }, [])
  useEffect(
    () => () => {
      for (const item of [kit.lit, kit.glow, kit.far, ...kit.tints.values()]) item.dispose()
      kit.tints.clear()
    },
    [kit],
  )

  const parts = useMemo(() => {
    const found = Object.values(nodes)
      .filter((node): node is Mesh => node instanceof Mesh)
      .map((node) => {
        const mesh = node.clone()
        const end = node.name.slice(node.name.lastIndexOf('_') + 1)
        mesh.material =
          node.name === 'road_sky_glow'
            ? kit.far
            : end === 'glow' || end === 'tint' || end === 'spark'
              ? kit.glow
              : kit.lit
        mesh.updateMatrix()
        return mesh
      })
    return new Map(found.map((mesh) => [mesh.name, mesh]))
  }, [nodes, kit])

  /** The material of a "_tint" mesh in one color. */
  const tint = (color: string) => {
    let material = kit.tints.get(color)
    if (!material) {
      material = new MeshBasicMaterial({ color, vertexColors: true, side: DoubleSide })
      kit.tints.set(color, material)
    }
    return material
  }

  return { parts, tint, far: kit.far }
}

export type Parts = ReturnType<typeof useRoadParts>['parts']

/** One mesh of the file, around its own zero point. */
export function Part({
  parts,
  name,
  material,
}: {
  parts: Parts
  name: string
  material?: Mesh['material']
}) {
  const mesh = parts.get(name)
  if (!mesh) return null
  return (
    <mesh
      geometry={mesh.geometry}
      material={material ?? mesh.material}
      position={mesh.position}
      quaternion={mesh.quaternion}
      scale={mesh.scale}
      raycast={noRaycast}
    />
  )
}

/** The lit and the shining mesh of one thing. */
export function Thing({ parts, name }: { parts: Parts; name: string }) {
  return (
    <>
      <Part parts={parts} name={`${name}_paint`} />
      <Part parts={parts} name={`${name}_glow`} />
    </>
  )
}

// ---------------------------------------------------------------- the road that builds itself

/** How far ahead of the visitor the road is finished, and how long a tile is on its way. */
const BUILT = 15
const FLIGHT = 11

/** How much of what stands at "s" is still missing: 0 is in place, 1 is not there at all. */
export const missingAt = (s: number, front: number) => MathUtils.clamp((s - front) / FLIGHT, 0, 1)

/**
 * Moves the front of the finished road after the visitor. It trails a little, so tiles can be
 * seen to arrive, but it never falls behind the feet.
 */
export function useFront(roam: RefObject<Roam>) {
  const front = useRef(-roam.current.z + 4)
  useFrame((_, delta) => {
    const s = -roam.current.z
    if (calm()) {
      front.current = 1e6
      return
    }
    const goal = s + BUILT
    front.current = Math.max(
      MathUtils.damp(front.current, goal, 1.6, Math.min(delta, 0.05)),
      s + 5,
    )
    // After a jump back, the road ahead is built again.
    if (front.current > goal + 20) front.current = goal
  })
  return front
}

const COLUMNS = Math.round((road.half * 2) / road.tile)
/** Rows of tiles that are drawn, behind the visitor and ahead. */
const BEHIND = 14
const ROWS = 62
const BAR = 0.5
const BARS = Math.round((ROWS * road.tile) / BAR)
const WALKED = new Color('#ff7a68')
const AHEAD = new Color('#ffffff')
const dummy = new Object3D()

function put(mesh: InstancedMesh | null, index: number, shown: boolean) {
  if (!mesh) return
  if (!shown) dummy.scale.setScalar(0)
  dummy.updateMatrix()
  mesh.setMatrixAt(index, dummy.matrix)
}

function reset() {
  dummy.position.set(0, 0, 0)
  dummy.rotation.set(0, 0, 0)
  dummy.scale.setScalar(1)
}

const TILES = [
  ['road_tile0_paint', ROWS * COLUMNS],
  ['road_tile1_paint', ROWS * COLUMNS],
  ['road_ghost_glow', ROWS * COLUMNS],
  ['road_bar_glow', BARS],
  ['road_post_paint', ROWS],
  ['road_post_glow', ROWS],
] as const

/** The tiles, the progress bar down their middle and the lamp posts at their sides. */
function Road({ parts, way, roam, front }: Props) {
  const meshes = useRef<(InstancedMesh | null)[]>([])

  useFrame(() => {
    const [even, odd, ghost, bar, postPaint, postGlow] = meshes.current
    const s = -roam.current.z
    const from = Math.max(Math.floor((s - ROAD_FROM) / road.tile) - BEHIND, 0)

    for (let step = 0; step < ROWS; step++) {
      const row = from + step
      const at = ROAD_FROM + (row + 0.5) * road.tile
      const real = row < way.rows
      for (let column = 0; column < COLUMNS; column++) {
        const index = step * COLUMNS + column
        const x = (column - (COLUMNS - 1) / 2) * road.tile
        const seed = row * COLUMNS + column
        // The tiles of one row do not arrive at the same moment.
        const missing = missingAt(at + hash(seed) * 3, front.current)
        const away = missing * missing
        for (const [mesh, parity] of [
          [even, 0],
          [odd, 1],
        ] as const) {
          reset()
          dummy.position.set(
            x + away * (hash(seed + 7) - 0.5) * 7,
            -away * (3 + hash(seed + 3) * 6),
            -at - away * 3,
          )
          dummy.rotation.set(away * (hash(seed + 11) - 0.5) * 5, away * 2, away * (hash(seed) - 0.5) * 4)
          dummy.scale.setScalar(1 - away * 0.4)
          put(mesh, index, real && missing < 1 && (row + column) % 2 === parity)
        }
        reset()
        dummy.position.set(x, 0, -at)
        put(ghost, index, real && missing > 0.04)
      }

      // A post at each side, on every fourth row.
      const post = Math.floor(step / 4) * 2
      if (step % 4 < 2) {
        const side = step % 4 ? 1 : -1
        const place = ROAD_FROM + (from + step - (step % 4) + 0.5) * road.tile
        reset()
        dummy.position.set(side * (road.half + 0.1), 0, -place)
        const shown = place < way.end && missingAt(place, front.current) === 0
        put(postPaint, post + (step % 4), shown)
        put(postGlow, post + (step % 4), shown)
      }
    }

    const first = ROAD_FROM + from * road.tile
    for (let index = 0; index < BARS; index++) {
      const at = first + (index + 0.5) * BAR
      reset()
      dummy.position.set(0, 0, -at)
      put(bar, index, at < way.end && missingAt(at, front.current) === 0)
      bar?.setColorAt(index, at < s + 0.4 ? WALKED : AHEAD)
    }

    for (const mesh of meshes.current) {
      if (!mesh) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  })

  return (
    <>
      {TILES.map(([name, count], at) => {
        const mesh = parts.get(name)
        if (!mesh) return null
        return (
          <instancedMesh
            key={name}
            ref={(item) => {
              meshes.current[at] = item
            }}
            args={[mesh.geometry, mesh.material as MeshBasicMaterial, count]}
            frustumCulled={false}
            raycast={noRaycast}
          />
        )
      })}
    </>
  )
}

const BOTS = [
  [-2.5, 2.2],
  [0.9, 4.0],
  [2.7, 6.4],
  [-1.1, 8.6],
] as const

/** The little robots that carry the next tiles to the end of the finished road. */
function Builders({ parts, way, front }: Props) {
  const bots = useRef<(Group | null)[]>([])
  const rotors = useRef<(Group | null)[]>([])

  useFrame(({ clock }) => {
    const time = calm() ? 0 : clock.elapsedTime
    BOTS.forEach(([x, ahead], index) => {
      const bot = bots.current[index]
      if (!bot) return
      const at = front.current + ahead
      bot.visible = at > ROAD_FROM && at < way.end - 1
      // Down to set a tile in place, and up again for the next one.
      const dip = Math.abs(Math.sin(time * 1.7 + index * 1.9))
      bot.position.set(x + Math.sin(time * 0.8 + index) * 0.4, 0.95 + dip * 1.3, -at)
      bot.rotation.set(0, Math.sin(time * 0.6 + index * 2) * 0.5, Math.sin(time * 2 + index) * 0.08)
      const rotor = rotors.current[index]
      if (rotor) rotor.rotation.y = time * 22
    })
  })

  return (
    <>
      {BOTS.map(([x], index) => (
        <group
          key={x}
          visible={false}
          ref={(item) => {
            bots.current[index] = item
          }}
        >
          <Thing parts={parts} name="road_bot" />
          <group
            position={PIVOTS.road_rotor_move}
            ref={(item) => {
              rotors.current[index] = item
            }}
          >
            <Part parts={parts} name="road_rotor_move" />
          </group>
        </group>
      ))}
    </>
  )
}

// ---------------------------------------------------------------- the world beside it

const KINDS = ['cursor', 'house', 'crane', 'tree', 'hourglass'] as const
const APART = 13

/** One half-made thing on its rock, beside the road. */
function Side({ parts, index }: { parts: Parts; index: number }) {
  const kind = KINDS[index % KINDS.length]
  const side = index % 2 ? -1 : 1
  const moving = useRef<Group>(null)

  useFrame(({ clock }) => {
    const thing = moving.current
    if (!thing || calm()) return
    const time = clock.elapsedTime + index * 1.7
    if (kind === 'crane') thing.rotation.z = Math.sin(time * 0.9) * 0.12
    // The glass rests, and then it turns over.
    else thing.rotation.z = (Math.floor(time / 7) + MathUtils.smoothstep(time % 7, 5.6, 7)) * Math.PI
  })

  const name = kind === 'crane' ? 'road_hook_move' : 'road_glass_move'
  return (
    <group
      position={[
        side * (14.5 + hash(index) * 5),
        -2.2 + hash(index + 9) * 2.6,
        -(9 + index * APART),
      ]}
      // The arm of the crane reaches to the road.
      rotation={[0, kind === 'crane' ? (side > 0 ? 0 : Math.PI) : -side * 0.5, 0]}
    >
      {kind === 'hourglass' ? (
        <Part parts={parts} name="road_hourglass_paint" />
      ) : (
        <Thing parts={parts} name={`road_${kind}`} />
      )}
      {(kind === 'crane' || kind === 'hourglass') && (
        <group ref={moving} position={PIVOTS[name]}>
          <Part parts={parts} name={name} />
        </group>
      )}
    </group>
  )
}

/** The things, clouds and far mountains within sight. */
function Scenery({ parts, way, roam }: Props) {
  const [at, setAt] = useState(() => Math.floor(-roam.current.z / APART))
  useFrame(() => {
    const next = Math.floor(-roam.current.z / APART)
    if (next !== at) setAt(next)
  })
  const range = (apart: number, behind: number, ahead: number) => {
    const s = at * APART
    const from = Math.max(Math.floor((s - behind) / apart), 0)
    const to = Math.ceil(Math.min(s + ahead, way.length + 30) / apart)
    return Array.from({ length: Math.max(to - from, 0) }, (_, step) => from + step)
  }

  return (
    <>
      {range(APART, 26, 110).map((index) => (
        <Side key={index} parts={parts} index={index} />
      ))}
      {range(9, 40, 140).map((index) => (
        <group
          key={index}
          position={[
            (index % 2 ? -1 : 1) * (24 + hash(index + 2) * 22),
            -12 + hash(index + 4) * 28,
            -(index * 9),
          ]}
          scale={0.7 + hash(index + 6)}
        >
          <Part parts={parts} name="road_cloud_paint" />
        </group>
      ))}
      {range(48, 60, 170).map((index) => (
        <group
          key={index}
          position={[
            (index % 2 ? 1 : -1) * (46 + hash(index + 12) * 18),
            -14 + hash(index + 14) * 9,
            -(20 + index * 48),
          ]}
          rotation={[0, hash(index) * 6, 0]}
        >
          <Thing parts={parts} name="road_isle" />
        </group>
      ))}
    </>
  )
}

/** The sky, which is as far away wherever the visitor stands, and the ring that turns in it. */
export function Sky({ parts, far }: { parts: Parts; far: Mesh['material'] }) {
  const dome = useRef<Group>(null)
  const ring = useRef<Group>(null)
  useFrame(({ camera, clock }) => {
    if (camera.far < 600) {
      camera.far = 600
      camera.updateProjectionMatrix()
    }
    dome.current?.position.copy(camera.position)
    if (ring.current && !calm()) ring.current.rotation.z = -clock.elapsedTime * 0.35
  })

  return (
    <group ref={dome}>
      <Part parts={parts} name="road_sky_glow" />
      <group position={[62, 66, -200]} rotation={[0, -0.25, 0]}>
        <group ref={ring} scale={11}>
          <Part parts={parts} name="road_spin_spark" material={far} />
        </group>
      </group>
    </group>
  )
}

/** The puzzle at the end of the road, which gets its last piece when the visitor arrives. */
function Puzzle({ parts, way, roam }: Props) {
  const piece = useRef<Group>(null)
  const done = useRef(0)
  const [x, y, z] = PIVOTS.road_piece_move

  useFrame(({ clock }, delta) => {
    const thing = piece.current
    if (!thing) return
    const near = -roam.current.z > way.end - 2
    const before = done.current
    done.current = calm()
      ? 1
      : MathUtils.clamp(before + Math.min(delta, 0.05) * (near ? 0.55 : -0.8), 0, 1)
    if (near && before < 1 && done.current === 1) playPop()
    const away = 1 - MathUtils.smoothstep(done.current, 0, 1)
    const bob = away * Math.sin(clock.elapsedTime * 1.6) * 0.25
    thing.position.set(x - away * 5.5, y + away * 1.6 + bob, z + away * 4)
    thing.rotation.set(away * 0.3, away * 0.8, away * 0.5)
  })

  return (
    <group position={[0, 0, -(way.length - 3)]}>
      <Thing parts={parts} name="road_puzzle" />
      <group ref={piece}>
        <Part parts={parts} name="road_piece_move" />
      </group>
    </group>
  )
}

type Props = {
  parts: Parts
  way: Way
  roam: RefObject<Roam>
  front: RefObject<number>
}

/** Everything around the billboards. */
export default function LoadingMap(props: Props) {
  const { parts, way } = props
  const spinner = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (spinner.current && !calm()) spinner.current.rotation.z = -clock.elapsedTime * 2.4
  })

  return (
    <>
      <Thing parts={parts} name="road_deck" />
      <group position={[0, 0, -(ROAD_FROM - 3)]}>
        <Thing parts={parts} name="road_arch" />
        <group ref={spinner} position={PIVOTS.road_spin_spark}>
          <Part parts={parts} name="road_spin_spark" />
        </group>
      </group>
      <group position={[0, 0, -way.end]} scale={[1, 1, END_SCALE]}>
        <Thing parts={parts} name="road_deck" />
      </group>

      <Road {...props} />
      <Builders {...props} />
      <Scenery {...props} />
      <Puzzle {...props} />
    </>
  )
}
