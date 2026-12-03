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
import chatterUrl from '../assets/dialogues/chatter.glb?url'
import { playNote, playRustle } from '../lib/ambience'
import { ARCH, LAYOUT, type Way } from '../lib/dialogues'
import type { Roam } from '../lib/roam'

const { street, pivots, house, bunting } = LAYOUT
const PIVOTS = pivots as unknown as Record<string, [number, number, number]>
const noRaycast = () => null
export const calm = () => Boolean(window.SakugaFX?.calm)
/** A number between 0 and 1 that is the same every time for "seed". */
export const hash = (seed: number) => {
  const value = Math.sin(seed * 91.7 + 13.1) * 43758.5453
  return value - Math.floor(value)
}

/** The meshes of the file, each with the material that the end of its name asks for. */
export function useChatterParts() {
  // Draco is off (models use Meshopt), so no decoder is fetched from a CDN.
  const { nodes, scene } = useGLTF(chatterUrl, false, true)
  useShared(chatterUrl, scene)

  const kit = useMemo(() => {
    const painted = { vertexColors: true, side: DoubleSide }
    return {
      lit: new MeshLambertMaterial({ ...painted, flatShading: true }),
      glow: new MeshBasicMaterial(painted),
      // The sky and its clouds stand behind the air.
      far: new MeshBasicMaterial({ ...painted, fog: false }),
      tints: new Map<string, MeshLambertMaterial>(),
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
          node.name === 'chatter_sky_glow' || node.name === 'chatter_cloud_glow'
            ? kit.far
            : end === 'glow' || end === 'spark'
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
      material = new MeshLambertMaterial({
        color: new Color(color),
        vertexColors: true,
        flatShading: true,
        side: DoubleSide,
      })
      kit.tints.set(color, material)
    }
    return material
  }

  return { parts, tint }
}

export type Parts = ReturnType<typeof useChatterParts>['parts']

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
      <Part parts={parts} name={`chatter_${name}_paint`} />
      <Part parts={parts} name={`chatter_${name}_glow`} />
    </>
  )
}

/** The sky, which is as far away wherever the visitor stands, and its clouds that drift. */
export function Sky({ parts }: { parts: Parts }) {
  const dome = useRef<Group>(null)
  const clouds = useRef<(Group | null)[]>([])
  useFrame(({ camera, clock }) => {
    if (camera.far < 600) {
      camera.far = 600
      camera.updateProjectionMatrix()
    }
    dome.current?.position.copy(camera.position)
    const time = calm() ? 0 : clock.elapsedTime
    clouds.current.forEach((cloud, index) => {
      if (!cloud) return
      cloud.position.x = MathUtils.euclideanModulo(hash(index) * 220 + time * 0.7, 220) - 110
    })
  })

  return (
    <group ref={dome}>
      <Part parts={parts} name="chatter_sky_glow" />
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <group
          key={index}
          ref={(item) => {
            clouds.current[index] = item
          }}
          // Half of them are ahead, and half behind.
          position={[0, 30 + hash(index + 3) * 34, (index % 2 ? 1 : -1) * (100 + hash(index + 7) * 50)]}
          rotation={[0, index % 2 ? Math.PI : 0, 0]}
          scale={0.8 + hash(index + 11) * 0.8}
        >
          <Part parts={parts} name="chatter_cloud_glow" />
        </group>
      ))}
    </group>
  )
}

type Props = {
  parts: Parts
  way: Way
  roam: RefObject<Roam>
}

/** The cobbles, the houses and what stands between them, within sight. */
function Scenery({ parts, way, roam }: Props) {
  const [at, setAt] = useState(() => Math.floor(-roam.current.z / street.segment))
  useFrame(() => {
    const next = Math.floor(-roam.current.z / street.segment)
    if (next !== at) setAt(next)
  })
  const s = at * street.segment
  /** The places that are "apart" from each other, from "behind" the visitor to "ahead". */
  const range = (apart: number, behind: number, ahead: number, first: number, last: number) => {
    const from = Math.floor(Math.max(s - behind, first) / apart)
    const to = Math.ceil(Math.min(s + ahead, last) / apart)
    return Array.from({ length: Math.max(to - from, 0) }, (_, step) => from + step)
  }
  const houses = ['cottage', 'tall', 'shop']
  const along = ['lamp', 'tree', 'crates']

  return (
    <>
      {range(street.segment, 32, 130, -32, way.length + 24).map((index) => (
        <group key={index} position={[0, 0, -(index + 0.5) * street.segment]}>
          <Thing parts={parts} name="street" />
        </group>
      ))}
      {range(house.step, 32, 120, -20, way.length + 16).map((index) =>
        [-1, 1].map((side) => (
          <group
            key={`${index} ${side}`}
            position={[side * house.x, 0, -(index * house.step + (side > 0 ? 3 : 0))]}
            rotation={[0, (-side * Math.PI) / 2, 0]}
          >
            <Thing
              parts={parts}
              name={houses[MathUtils.euclideanModulo(index + (side > 0 ? 1 : 0), 3)]}
            />
          </group>
        )),
      )}
      {range(8, 24, 90, 0, way.length - 4).map((index) =>
        [-1, 1].map((side) => (
          <group key={`${index} ${side}`} position={[side * 7.4, 0, -(index * 8 + 6)]}>
            <Thing
              parts={parts}
              name={along[MathUtils.euclideanModulo(index + (side > 0 ? 1 : 0), 3)]}
            />
          </group>
        )),
      )}
    </>
  )
}

/** Strings of flags across the street, which sway in the wind. */
function Bunting({ parts, way, roam }: Props) {
  const APART = 9.6
  const strings = useRef<(Group | null)[]>([])
  const [at, setAt] = useState(() => Math.floor(-roam.current.z / APART))
  const first = Math.max(at - 2, 0)
  const last = Math.min(at + 9, Math.floor((way.length - 14) / APART))

  useFrame(({ clock }) => {
    const next = Math.floor(-roam.current.z / APART)
    if (next !== at) setAt(next)
    const time = calm() ? 0 : clock.elapsedTime
    strings.current.forEach((string, step) => {
      if (string) string.rotation.x = Math.sin(time * 1.4 + (first + step) * 1.9) * 0.16
    })
  })

  return (
    <>
      {Array.from({ length: Math.max(last - first + 1, 0) }, (_, step) => (
        <group
          key={first + step}
          ref={(item) => {
            strings.current[step] = item
          }}
          position={[0, bunting, -((first + step) * APART + 12.5)]}
        >
          <Part parts={parts} name="chatter_bunting_paint" />
        </group>
      ))}
    </>
  )
}

/** Cats that sit at the edge of the cobbles and watch, every so often along the way. */
function Cats({ parts, way, roam }: Props) {
  const APART = 29
  const tails = useRef<(Group | null)[]>([])
  const [at, setAt] = useState(() => Math.floor(-roam.current.z / APART))
  const first = Math.max(at - 1, 0)
  const places = Array.from({ length: 4 }, (_, step) => first + step).filter(
    (index) => index * APART + 8 < way.end - 4,
  )

  useFrame(({ clock }) => {
    const next = Math.floor(-roam.current.z / APART)
    if (next !== at) setAt(next)
    const time = calm() ? 0 : clock.elapsedTime
    tails.current.forEach((tail, step) => {
      if (tail) tail.rotation.y = Math.sin(time * 2.2 + step * 2) * 0.5
    })
  })

  return (
    <>
      {places.map((index, step) => {
        const side = index % 2 ? 1 : -1
        return (
          <group
            key={index}
            position={[side * 2.75, 0, -(index * APART + 8)]}
            // It looks back at who comes up the street.
            rotation={[0, -side * 0.6, 0]}
            scale={1.15}
          >
            <Part parts={parts} name="chatter_cat_paint" />
            <group position={PIVOTS.chatter_tail_move}>
              <group
                ref={(item) => {
                  tails.current[step] = item
                }}
              >
                <Part parts={parts} name="chatter_tail_move" />
              </group>
            </group>
          </group>
        )
      })}
    </>
  )
}

/** Where the birds of a flock stand, and which way each one flies off. */
const BIRDS = [
  { x: -0.5, z: 0.3, turn: 0.8, off: -1 },
  { x: 0.35, z: -0.25, turn: -0.5, off: 1 },
  { x: 0.05, z: 0.75, turn: 2.6, off: -0.4 },
  { x: 0.75, z: 0.5, turn: -2.1, off: 0.7 },
]
/** How far from one flock to the next, how near a visitor scares it, and how far lets it back. */
const FLOCKS = 21
const SCARE = 3.4
const BACK = 14

/** Pigeons on the cobbles. They peck, and take wing when the visitor comes close. */
function Flock({ parts, s, x, roam }: { parts: Parts; s: number; x: number; roam: RefObject<Roam> }) {
  const birds = useRef<(Group | null)[]>([])
  const wings = useRef<(Group | null)[]>([])
  /** Seconds in the air; below zero on the ground. */
  const flown = useRef(-1)

  useFrame(({ clock }, delta) => {
    const time = clock.elapsedTime
    const gap = Math.hypot(roam.current.x - x, -roam.current.z - s)
    if (calm()) flown.current = -1
    else if (flown.current < 0 && gap < SCARE) {
      flown.current = 0
      playRustle(0.45)
    } else if (flown.current >= 0) {
      flown.current += Math.min(delta, 0.05)
      if (flown.current > 4 && gap > BACK) flown.current = -1
    }
    const air = flown.current
    BIRDS.forEach((bird, index) => {
      const group = birds.current[index]
      if (!group) return
      group.visible = air < 3.5
      if (air < 0) {
        // Now and then one dips its head to the ground.
        const peck = Math.max(Math.sin(time * 1.7 + index * 2.4 + s), 0) ** 6
        group.position.set(bird.x, 0, bird.z)
        group.rotation.set(calm() ? 0 : peck * 0.5, bird.turn, 0)
      } else {
        // Up, outward and away along the street, each a little later than the one before.
        const up = Math.max(air - index * 0.09, 0)
        group.position.set(
          bird.x + bird.off * up * 2.6,
          up * 2.4 + up * up * 0.7,
          bird.z - up * (2 + index * 0.4),
        )
        group.rotation.set(-0.35, Math.PI - bird.off * 0.5, 0)
      }
      const beat = air < 0 ? -1.35 : Math.sin(time * 24 + index) * 0.9
      for (const side of [0, 1]) {
        const wing = wings.current[index * 2 + side]
        if (wing) wing.rotation.z = beat
      }
    })
  })

  return (
    <group position={[x, 0, -s]}>
      {BIRDS.map((_, index) => (
        <group
          key={index}
          ref={(item) => {
            birds.current[index] = item
          }}
        >
          <Part parts={parts} name="chatter_pigeon_paint" />
          {[1, -1].map((side, which) => (
            // The model has one wing; the other is its mirror image.
            <group key={side} scale={[side, 1, 1]}>
              <group position={PIVOTS.chatter_wing_move}>
                <group
                  ref={(item) => {
                    wings.current[index * 2 + which] = item
                  }}
                >
                  <Part parts={parts} name="chatter_wing_move" />
                </group>
              </group>
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}

function Pigeons({ parts, way, roam }: Props) {
  const [at, setAt] = useState(() => Math.floor(-roam.current.z / FLOCKS))
  useFrame(() => {
    const next = Math.floor(-roam.current.z / FLOCKS)
    if (next !== at) setAt(next)
  })
  const first = Math.max(at - 1, 0)

  return (
    <>
      {Array.from({ length: 4 }, (_, step) => first + step)
        .filter((index) => index * FLOCKS + 9 < way.end - 6)
        .map((index) => (
          <Flock
            key={index}
            parts={parts}
            s={index * FLOCKS + 9}
            x={(hash(index + 5) - 0.5) * 1.6}
            roam={roam}
          />
        ))}
    </>
  )
}

/** How near the end a visitor must be for the bell to ring. */
const HEARD = 12

/** The bell tower at the end of the street. Its clock shows the time of the visitor. */
function Tower({ parts, way, roam }: Props) {
  const bell = useRef<Group>(null)
  const hand = useRef<Group>(null)
  const swing = useRef(0)
  const side = useRef(1)

  useFrame(({ clock }, delta) => {
    const near = -roam.current.z > way.end - HEARD
    swing.current = MathUtils.damp(swing.current, Number(near && !calm()), 1.2, Math.min(delta, 0.05))
    const wave = Math.sin(clock.elapsedTime * 3.4)
    if (bell.current) bell.current.rotation.z = wave * 0.55 * swing.current
    // One stroke at every turn of the swing.
    if (swing.current > 0.5 && Math.sign(wave) !== side.current && wave !== 0) {
      side.current = Math.sign(wave)
      playNote(side.current > 0 ? 62 : 57)
    }
    if (hand.current) {
      const now = new Date()
      hand.current.rotation.z = (-(now.getMinutes() + now.getSeconds() / 60) * Math.PI) / 30
    }
  })

  return (
    <group position={[0, 0, -way.length]}>
      <Thing parts={parts} name="tower" />
      <group position={PIVOTS.chatter_bell_move}>
        <group ref={bell}>
          <Part parts={parts} name="chatter_bell_move" />
        </group>
      </group>
      <group position={PIVOTS.chatter_hand_spark}>
        <group ref={hand}>
          <Part parts={parts} name="chatter_hand_spark" />
        </group>
      </group>
    </group>
  )
}

/** Everything around the groups of folk. */
export default function ChatterMap(props: Props) {
  const { parts } = props
  return (
    <>
      <Scenery {...props} />
      <group position={[0, 0, -ARCH]}>
        <Thing parts={parts} name="arch" />
      </group>
      <Bunting {...props} />
      <Cats {...props} />
      <Pigeons {...props} />
      <Tower {...props} />
    </>
  )
}
