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
  type Group,
} from 'three'
import satchelUrl from '../assets/items/satchel.glb?url'
import { playPop } from '../lib/ambience'
import { LAYOUT, STRAP, type Way } from '../lib/items'
import type { Roam } from '../lib/roam'

const { tape, table, pivots, bag, tilt } = LAYOUT
const PIVOTS = pivots as unknown as Record<string, [number, number, number]>
const noRaycast = () => null
export const calm = () => Boolean(window.SakugaFX?.calm)
/** A number between 0 and 1 that is the same every time for "seed". */
const hash = (seed: number) => {
  const value = Math.sin(seed * 91.7 + 13.1) * 43758.5453
  return value - Math.floor(value)
}

/** The meshes of the file, each with the material that the end of its name asks for. */
export function useSatchelParts() {
  // Draco is off (models use Meshopt), so no decoder is fetched from a CDN.
  const { nodes, scene } = useGLTF(satchelUrl, false, true)
  useShared(satchelUrl, scene)

  const kit = useMemo(() => {
    const painted = { vertexColors: true, side: DoubleSide }
    return {
      lit: new MeshLambertMaterial({ ...painted, flatShading: true }),
      glow: new MeshBasicMaterial(painted),
      // The room stands behind the air.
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
          node.name === 'satchel_sky_glow'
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
      material = new MeshBasicMaterial({ color: new Color(color), vertexColors: true, side: DoubleSide })
      kit.tints.set(color, material)
    }
    return material
  }

  return { parts, tint }
}

export type Parts = ReturnType<typeof useSatchelParts>['parts']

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
      <Part parts={parts} name={`satchel_${name}_paint`} />
      <Part parts={parts} name={`satchel_${name}_glow`} />
    </>
  )
}

// ---------------------------------------------------------------- the great things of the table

type Name =
  | 'jar'
  | 'teacup'
  | 'coins'
  | 'pencil'
  | 'scissors'
  | 'thread'
  | 'key'
  | 'envelopes'
  | 'musicbox'
  | 'parcel'
  | 'candle'
  | 'watch'
  | 'compass'
  | 'ink'
  | 'dice'
  | 'bread'
  | 'potion'
  | 'gem'

/** What lies around in each wing. */
const THINGS: Record<string, Name[]> = {
  Pantry: ['jar', 'teacup', 'bread', 'potion', 'candle'],
  Workbench: ['scissors', 'thread', 'pencil', 'gem', 'compass'],
  Parcels: ['parcel', 'envelopes', 'thread', 'dice', 'key'],
  'Coin Purse': ['coins', 'dice', 'key', 'gem', 'watch'],
  Errands: ['envelopes', 'ink', 'compass', 'pencil', 'key'],
  'Music Case': ['musicbox', 'candle', 'watch', 'ink', 'teacup'],
  Keepsakes: ['gem', 'potion', 'candle', 'watch', 'parcel'],
  Events: ['dice', 'parcel', 'compass', 'jar', 'gem'],
}

/** The part of a thing that moves, and how. "time" is its own, so two of a kind differ. */
const MOVES: Partial<Record<Name, { part: string; move: (group: Group, time: number) => void }>> = {
  teacup: {
    part: 'satchel_steam_spark',
    move: (steam, time) => {
      steam.rotation.y = time * 0.5
      steam.scale.set(1, 1 + Math.sin(time * 1.3) * 0.12, 1)
    },
  },
  musicbox: { part: 'satchel_drum_move', move: (drum, time) => (drum.rotation.x = time * 0.8) },
  candle: {
    part: 'satchel_flame_spark',
    move: (flame, time) => {
      const flicker = Math.sin(time * 11) * 0.06 + Math.sin(time * 17.3) * 0.04
      flame.scale.set(1 - flicker, 1 + flicker * 2, 1 - flicker)
      flame.rotation.z = Math.sin(time * 3.1) * 0.08
    },
  },
  // It ticks: one step for every second.
  watch: {
    part: 'satchel_hand_spark',
    move: (hand, time) => {
      const tick = Math.floor(time) + MathUtils.smoothstep(time % 1, 0, 0.18)
      hand.rotation.y = (-tick * Math.PI) / 30
    },
  },
  compass: {
    part: 'satchel_needle_move',
    move: (needle, time) =>
      (needle.rotation.y = Math.sin(time * 0.7) * 0.9 + Math.sin(time * 4.1) * 0.06),
  },
}

function Great({ parts, name, seed }: { parts: Parts; name: Name; seed: number }) {
  const moving = useRef<Group>(null)
  const motion = MOVES[name]
  useFrame(({ clock }) => {
    if (moving.current && motion && !calm()) motion.move(moving.current, clock.elapsedTime + seed * 3.7)
  })

  return (
    <>
      <Thing parts={parts} name={name} />
      {motion && (
        // The face of the watch leans, and its hand goes round on that face.
        <group position={PIVOTS[motion.part]} rotation={[name === 'watch' ? tilt : 0, 0, 0]}>
          <group ref={moving}>
            <Part parts={parts} name={motion.part} />
          </group>
        </group>
      )}
    </>
  )
}

/** The space from one great thing to the next. */
const APART = 6.5

/** The table, its things, the lamps and the windows within sight. */
function Scenery({ parts, way, roam, wing }: Props) {
  const [at, setAt] = useState(() => Math.floor(-roam.current.z / table.segment))
  useFrame(() => {
    const next = Math.floor(-roam.current.z / table.segment)
    if (next !== at) setAt(next)
  })
  const s = at * table.segment
  /** The places that are "apart" from each other, from "behind" the visitor to "ahead". */
  const range = (apart: number, behind: number, ahead: number, first: number) => {
    const from = Math.floor(Math.max(s - behind, first) / apart)
    const to = Math.ceil(Math.min(s + ahead, way.length + 14) / apart)
    return Array.from({ length: Math.max(to - from, 0) }, (_, step) => from + step)
  }
  const things = THINGS[wing] ?? THINGS.Keepsakes

  return (
    <>
      {range(table.segment, 32, 120, -24).map((index) => (
        <group key={index} position={[0, 0, -(index + 0.5) * table.segment]}>
          <Thing parts={parts} name="table" />
        </group>
      ))}
      {range(APART, 24, 100, 0).map((index) =>
        [-1, 1].map((side) => {
          const seed = index * 2 + (side > 0 ? 1 : 0)
          // The two sides never show the same thing next to each other.
          const name = things[(index + (side > 0 ? 2 : 0)) % things.length]
          const z = -(index * APART + (side > 0 ? APART / 2 : 0))
          // The space beside the satchel stays free.
          if (-z > way.end - 2) return null
          return (
            <group
              key={seed}
              position={[side * (11.2 + hash(seed) * 2.6), 0, z]}
              rotation={[0, -side * (0.35 + hash(seed + 5) * 0.8), 0]}
              scale={0.85 + hash(seed + 9) * 0.3}
            >
              <Great parts={parts} name={name} seed={seed} />
            </group>
          )
        }),
      )}
      {range(52, 70, 150, 0).map((index) => {
        const side = index % 2 ? 1 : -1
        return (
          <group
            key={index}
            position={[side * 26, -3, -(index * 52 + 24)]}
            rotation={[0, side > 0 ? 0 : Math.PI, 0]}
          >
            <Thing parts={parts} name="lamp" />
          </group>
        )
      })}
      {range(64, 70, 180, 0).map((index) => {
        const side = index % 2 ? -1 : 1
        return (
          <group
            key={index}
            position={[side * 44, 15, -(index * 64 + 50)]}
            rotation={[0, -side * 1.1, 0]}
          >
            <Thing parts={parts} name="window" />
          </group>
        )
      })}
    </>
  )
}

/** The tape, from its start to a little past the last row. */
function Tape({ parts, way, roam }: Props) {
  const [at, setAt] = useState(() => Math.floor(-roam.current.z / tape.segment))
  useFrame(() => {
    const next = Math.floor(-roam.current.z / tape.segment)
    if (next !== at) setAt(next)
  })
  const from = Math.max(at - 8, 0)
  const to = Math.min(at + 26, Math.ceil(way.end / tape.segment))

  return (
    <>
      {Array.from({ length: Math.max(to - from, 0) }, (_, step) => from + step).map((index) => (
        <group key={index} position={[0, 0, -(index + 0.5) * tape.segment]}>
          <Part parts={parts} name="satchel_tape_paint" />
        </group>
      ))}
    </>
  )
}

// ---------------------------------------------------------------- what moves along the table

/** How far a beetle or a marble goes before it starts again. */
const LOOP = 70

/** Two wind-up beetles and two marbles that run outside the stands. */
function Runners({ parts, roam }: Props) {
  const beetles = useRef<(Group | null)[]>([])
  const winders = useRef<(Group | null)[]>([])
  const marbles = useRef<(Group | null)[]>([])

  useFrame(({ clock }) => {
    const time = calm() ? 0 : clock.elapsedTime
    const s = -roam.current.z
    // A place on the loop that stays near the visitor, wherever they walk.
    const near = (along: number) => s - 22 + MathUtils.euclideanModulo(along - s, LOOP)

    for (const [index, side] of [-1, 1].entries()) {
      const beetle = beetles.current[index]
      if (beetle) {
        const along = near(time * 1.9 * side + index * 31)
        const waddle = Math.sin(time * 13 + index)
        beetle.position.set(side * 8.1 + Math.sin(time * 0.7 + index * 2) * 0.4, Math.abs(waddle) * 0.05, -along)
        // The model looks toward -z, which is along the way.
        beetle.rotation.set(0, (side > 0 ? 0 : Math.PI) + waddle * 0.05, waddle * 0.04)
      }
      const winder = winders.current[index]
      if (winder) winder.rotation.y = time * 3.5
      const marble = marbles.current[index]
      if (marble) {
        const along = near(index * 44 + Math.sin(time * 0.23 + index * 2) * 26)
        marble.position.set(-side * 9.2, 0.7, -along)
        marble.rotation.set(-along / 0.7, 0, 0)
      }
    }
  })

  return (
    <>
      {[0, 1].map((index) => (
        <group key={index}>
          <group
            ref={(item) => {
              beetles.current[index] = item
            }}
          >
            <Thing parts={parts} name="beetle" />
            <group
              position={PIVOTS.satchel_winder_move}
              ref={(item) => {
                winders.current[index] = item
              }}
            >
              <Part parts={parts} name="satchel_winder_move" />
            </group>
          </group>
          <group
            ref={(item) => {
              marbles.current[index] = item
            }}
          >
            <Thing parts={parts} name="marble" />
          </group>
        </group>
      ))}
    </>
  )
}

/** How far the flap hangs open from afar, and when the visitor stands before it. */
const SHUT = -0.1
const OPEN = -1.9

/** The satchel at the end, which lifts its flap for who comes near. */
function Satchel({ parts, way, roam }: Props) {
  const flap = useRef<Group>(null)
  const open = useRef(0)

  useFrame((_, delta) => {
    const thing = flap.current
    if (!thing) return
    const near = -roam.current.z > way.end - 12
    const before = open.current
    open.current = calm()
      ? 1
      : MathUtils.clamp(before + Math.min(delta, 0.05) * (near ? 0.6 : -0.6), 0, 1)
    if (near && before < 1 && open.current === 1) playPop()
    thing.rotation.x = MathUtils.lerp(SHUT, OPEN, MathUtils.smoothstep(open.current, 0, 1))
  })

  return (
    <group position={[0, 0, -way.length]}>
      <Thing parts={parts} name="bag" />
      <group position={PIVOTS.satchel_flap_move}>
        <group ref={flap}>
          <Part parts={parts} name="satchel_flap_move" />
        </group>
      </group>
      <pointLight color="#ffc46a" position={[0, bag.height * 0.4, -2]} intensity={60} distance={22} />
    </group>
  )
}

/** The room, which is as far away wherever the visitor stands. */
export function Sky({ parts }: { parts: Parts }) {
  const dome = useRef<Group>(null)
  useFrame(({ camera }) => {
    if (camera.far < 600) {
      camera.far = 600
      camera.updateProjectionMatrix()
    }
    dome.current?.position.copy(camera.position)
  })

  return (
    <group ref={dome}>
      <Part parts={parts} name="satchel_sky_glow" />
    </group>
  )
}

type Props = {
  parts: Parts
  way: Way
  roam: RefObject<Roam>
  /** The open wing, which says what lies around. */
  wing: string
}

/** Everything around the stands. */
export default function SatchelMap(props: Props) {
  const { parts } = props
  return (
    <>
      <Scenery {...props} />
      <Tape {...props} />
      <group position={[0, 0, -STRAP]}>
        <Thing parts={parts} name="strap" />
      </group>
      <Runners {...props} />
      <Satchel {...props} />
    </>
  )
}
