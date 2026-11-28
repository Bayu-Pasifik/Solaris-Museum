import layout from '../assets/items/satchel.json'
import { useJson } from './characters'
import type { ElementTheme } from './elements'
import type { Circle, Floor, Gate, Spot } from './roam'

/*
 * The Items room, and the Spilled Satchel that walks through it: a giant's table, with a
 * measuring tape down the middle, a stand for every item beside it, and the satchel at the end.
 * It is modeled by scripts/build-satchel.py, which also writes the layout read here.
 *
 * The way goes along "-z". "s" is the way walked along it.
 */

export const LAYOUT = layout
const { tape, stands } = layout

/** One entry of public/data/items.json, written by scripts/add-items.mjs. */
export type Item = {
  id: string
  name: string
  /** The kind that the game gives it, such as "Dish". */
  type: string
  /** The part of the table that it lies on. */
  wing: string
  /** From 1 to 5. */
  rarity: number
  /** The icon, as a path inside public/. */
  picture: string
  /** What it does, and what the game tells about it. */
  effect?: string
  story?: string
  /** Where the game gives it out. */
  from?: string[]
}

export const useItems = () => useJson<Item[]>('data/items.json', Array.isArray)

export const WINGS = [
  'Pantry',
  'Workbench',
  'Parcels',
  'Coin Purse',
  'Errands',
  'Music Case',
  'Keepsakes',
  'Events',
] as const

const THEMES: Record<(typeof WINGS)[number], ElementTheme> = {
  Pantry: { deep: '#a8502a', pale: '#ffe9d8', accent: '#ff9d5c' },
  Workbench: { deep: '#2d6f78', pale: '#dcf3f4', accent: '#4fbfb8' },
  Parcels: { deep: '#a8323a', pale: '#ffe2e0', accent: '#ff7a68' },
  'Coin Purse': { deep: '#8f6414', pale: '#fff0cc', accent: '#f2b843' },
  Errands: { deep: '#3d4f9e', pale: '#e4e9ff', accent: '#7d8cec' },
  'Music Case': { deep: '#6a3f9e', pale: '#efe3ff', accent: '#b48cf5' },
  Keepsakes: { deep: '#a82a68', pale: '#ffe0ee', accent: '#ff6fa8' },
  Events: { deep: '#2f7d3e', pale: '#e0f5df', accent: '#6fcf8a' },
}
export const themeOf = ({ wing }: Item) => THEMES[wing as keyof typeof THEMES] ?? THEMES.Keepsakes

/** The colors of the ring on a stand, by rarity, as the game uses them. */
export const RARITY = ['#c9d2e0', '#c9d2e0', '#6fd68a', '#58b7ff', '#c58bff', '#ffcf4d'] as const
export const rarityColor = (rarity: number) => RARITY[rarity] ?? RARITY[0]

/** In a wing the finest items come first, and items of one kind stay together. */
export const byFinest = (a: Item, b: Item) =>
  a.type.localeCompare(b.type) || b.rarity - a.rarity || a.name.localeCompare(b.name)

/** Stands in a row: the near and the far one, on both sides. */
export const PER_ROW = 4

/** Where a stand is: how far along the way, how far to the side, and which line it is in. */
export type Stand = { s: number; x: number; side: -1 | 1; line: 'near' | 'far'; row: number }

export function standAt(index: number): Stand {
  const row = Math.floor(index / PER_ROW)
  const slot = index % PER_ROW
  const side = slot % 2 ? 1 : -1
  const line = slot < 2 ? 'near' : 'far'
  const { x, shift } = stands[line]
  return { s: stands.first + row * stands.step + shift, x: side * x, side, line, row }
}

/** Free tape behind the last row, and free table before the satchel. */
const AFTER = 9
const BEFORE_BAG = 7

/** The way of one wing: how many rows it has, and where its tape and its satchel are. */
export function layOut(count: number) {
  const rows = Math.ceil(count / PER_ROW)
  const end = stands.first + Math.max(rows - 1, 0) * stands.step + AFTER
  return { count, rows, end, length: end + BEFORE_BAG }
}

export type Way = ReturnType<typeof layOut>

/** Where the strap of the satchel arches over the tape. */
export const STRAP = 7.5

/** The way back to the lobby, beside the start of the tape. */
export const EXIT: Gate = { position: [-4.2, 0, -3.6], turn: Math.PI * 0.72, open: true }

/** Where a visitor stands who arrives. */
export const START: Spot = { x: 0, z: -2, yaw: 0, pitch: 0.06, heading: Math.PI }

/** The sides that can be walked on before the stands begin. */
const YARD = 5

export function floorOf({ count, end }: Way): Floor {
  // The feet of the strap.
  const circles: Circle[] = [-4.6, 4.6].map((x) => ({ x, z: -STRAP, radius: 0.9 }))
  const far = end - 1.5
  return {
    gates: [EXIT],
    circles,
    far: -far,
    side: YARD,
    inside: (x, z) => {
      const s = -z
      if (s < -1 || s > far) return false
      const open = s < stands.first - 2.5 || count === 0
      return Math.abs(x) <= (open ? YARD : tape.walk)
    },
  }
}

/** How far a walker who is seen from behind looks past an item, so the body does not hide it. */
const ASIDE = 0.3

/** Where a visitor stands to look at an item. */
export function spotAtStand({ s, x, side, line }: Stand, third: boolean): Spot {
  const near = line === 'near'
  // A tall screen shows less at the sides, so the walker steps back.
  const tall = window.innerHeight > window.innerWidth
  // A near item is seen from the middle of the tape. A far one is seen from its edge, almost
  // from the side, through the gap between two near stands.
  const at = near ? side * (tall ? -0.8 : 0.1) : side * tape.walk
  const back = near ? (tall ? 2.8 : 2.6) : 0.9
  const heading = Math.atan2(x - at, -back)
  return {
    x: at,
    z: -(s - back),
    yaw: heading + Math.PI - (third ? side * ASIDE : 0),
    pitch: third ? 0.08 : Math.atan2(stands[line].icon - 1.6, Math.hypot(x - at, back)),
    heading,
  }
}
