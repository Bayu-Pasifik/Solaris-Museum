import layout from '../assets/cubes/island.json'
import { useJson } from './characters'
import type { Floor, Gate, Spot } from './roam'

/** Cube Island, where the cubes of the Cubie Derby hop about. Its model and the places of the
 * things on it come from scripts/build-cubes.py. */
export const LAYOUT = layout

/** One entry of public/data/cubes.json, written by scripts/add-cubes.mjs. */
export type Cube = {
  id: string
  name: string
  model: string
  picture: string
  /** The animation clips of the model. Some cubes have no "Jump01", "Cheer01" or "Show1". */
  clips: string[]
}

export const useCubes = () => useJson<Cube[]>('data/cubes.json', Array.isArray)

const smooth = (value: number) => {
  const t = Math.min(Math.max(value, 0), 1)
  return t * t * (3 - 2 * t)
}

/** How far the shore is from the middle, in the direction of an angle. */
export const shore = (angle: number) =>
  LAYOUT.shore.waves.reduce(
    (sum, [high, around, shift]) => sum + high * Math.sin(around * angle + shift),
    LAYOUT.shore.radius,
  )

/** The height of the ground, as scripts/build-cubes.py computes it. */
export function heightAt(x: number, z: number) {
  const radius = Math.hypot(x, z)
  const edge = shore(Math.atan2(z, x))
  const { width, fall } = LAYOUT.beach
  const hills =
    LAYOUT.hills.reduce(
      (sum, [hx, hz, wide, high]) =>
        sum + high * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (wide * wide)),
      0,
    ) *
    (1 - smooth((radius - (edge - 8)) / 5))
  return hills - fall * smooth((radius - (edge - width)) / width)
}

/** Whether a point is on the island, at least "margin" metres from the shore. */
export const onLand = (x: number, z: number, margin: number) =>
  Math.hypot(x, z) < shore(Math.atan2(z, x)) - margin

/** Whether a round thing of this size has room at a point. */
export const isClear = (x: number, z: number, size: number) =>
  LAYOUT.obstacles.every(([ox, oz, radius]) => Math.hypot(x - ox, z - oz) > radius + size)

export const EXIT = LAYOUT.gate as unknown as Pick<Gate, 'position' | 'turn'>

export const FLOOR: Floor = {
  gates: [{ ...EXIT, open: true }],
  circles: LAYOUT.obstacles.map(([x, z, radius]) => ({ x, z, radius: radius + 0.25 })),
  far: -40,
  // Also how far to the side the camera behind a walker may go.
  side: 40,
  inside: (x, z) => onLand(x, z, 1.1),
  height: heightAt,
}

/** In front of the gate, looking over the island. */
export const START: Spot = { ...LAYOUT.start, yaw: 0, pitch: 0, heading: Math.PI }

/** The camera behind a walker looks a little to the side, so the body does not hide the point. */
const ASIDE = 0.4

/** Where a walker stands to look at what is at a point: a few steps toward the middle. */
export function spotAt(x: number, z: number, third: boolean): Spot {
  const away = third ? 2.2 : 2.7
  const toMiddle = Math.atan2(-x, -z)
  // How far behind the walker the eyes are.
  const eyes = third ? away + 3 : away
  /** How much is in the way of the eyes on one side of the point: the fewer, the better. */
  const blocked = (turn: number) => {
    const from = toMiddle + turn
    const px = x + Math.sin(from) * away
    const pz = z + Math.cos(from) * away
    if (!onLand(px, pz, 1.4) || !isClear(px, pz, 0.5)) return Infinity
    // Trees are much wider than the trunk that is in the way of a walker.
    return [0.4, 0.7, 1].filter((part) => {
      const at = eyes * part
      return !isClear(x + Math.sin(from) * at, z + Math.cos(from) * at, 1)
    }).length
  }
  const turns = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]
  const turn = turns.reduce((best, next) => (blocked(next) < blocked(best) ? next : best))
  const from = toMiddle + turn
  // A walker with the yaw "from" looks straight back at the point.
  return {
    x: x + Math.sin(from) * away,
    z: z + Math.cos(from) * away,
    yaw: third ? from + ASIDE : from,
    pitch: third ? -0.15 : -0.42,
    heading: from + Math.PI,
  }
}
