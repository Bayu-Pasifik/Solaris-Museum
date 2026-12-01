import layout from '../assets/map/orrery.json'
import { regionColors, type Area, type Region } from './map'
import type { Spot } from './roam'

/*
 * The walked Map room: every region is a flat land with one straight road down its middle. The
 * areas stand beside it in the order of their numbers, left and right in turn, so the way is
 * always forward. The models are made by scripts/build-orrery.py, which also writes the layout
 * read here.
 *
 * The visitor arrives at the zero point and looks along -z. "x" is positive to the right.
 */

export const LAYOUT = layout

/** An area as the walk lists it, with its number along the road of its region. */
export type Land = { id: string; no: number; name: string; region: Region; area: Area }

export const landsOf = (regions: Region[]): Land[] =>
  regions.flatMap((region) =>
    region.areas.map((area, index) => ({
      id: `${region.id}/${area.id}`,
      no: index + 1,
      name: area.name,
      region,
      area,
    })),
  )

export const wingOf = ({ region }: Land) => region.name
export const colorsOf = ({ region }: Land) => regionColors(region.id)

type Motion = 'spin' | 'wheel' | 'flag' | 'rock' | 'sway' | 'bob' | 'tumble' | 'rise' | 'pulse'
type Model = { pivot: [number, number, number]; motion: Motion; high: number }

export const MODELS = layout.sites as unknown as Record<string, Model>
const KINDS = layout.areas as Record<string, string>
/** The landmark of an area that the script does not know. */
const SPARE = 'cairn'

type Air = {
  /** The sky above and at the horizon, by day and by night. */
  day: [string, string]
  night: [string, string]
  sun: string
  /** The ground in two shades, and the road. */
  ground: [string, string]
  road: string
  /** The notes that sound when an area is surveyed. */
  notes: number[]
}

const AIRS: Record<number, Air> = {
  1: { day: ['#2f8fd6', '#ffe3a8'], night: ['#0c1440', '#6a3f7a'], sun: '#fff0cc', ground: ['#c99b3a', '#8fb356'], road: '#f6e6b4', notes: [72, 74, 79, 81] },
  900: { day: ['#0c1a44', '#2f7f9e'], night: ['#03061a', '#14305c'], sun: '#cfeaff', ground: ['#101c3e', '#22386a'], road: '#4a6494', notes: [69, 76, 79, 83] },
  3: { day: ['#3f78d8', '#ffd0c0'], night: ['#171048', '#8a4a76'], sun: '#ffe8d8', ground: ['#c9845a', '#86a85a'], road: '#f8ead0', notes: [76, 79, 83, 88] },
  4: { day: ['#4f86c8', '#dff0ff'], night: ['#050c2e', '#2a5c78'], sun: '#eaf4ff', ground: ['#c3dbf6', '#eef6ff'], road: '#7fa6d6', notes: [74, 81, 86, 83] },
}
export const airOf = (id: number) => AIRS[id] ?? AIRS[900]

/** The small things of a region that the script does not know are those of this one. */
export const kitOf = (id: number) => (layout.regions.includes(id) ? id : 900)

/** How far down the road the first area stands, and how far each next one is from it. */
const FIRST = 12
const GAP = 8
/** Half the width of the road, and of the ground that can be walked on. */
export const ROAD = 1.9
export const HALF = 13
/** From the middle of a landmark: how far its ground reaches. */
export const GROUND = 3.1
/** How far past the last area the gates to the other regions stand. */
const TAIL = 14
/** How far behind the place of arrival the gate to the lobby stands. */
export const BACK = 6.5

/** A thing on the ground: where it stands, and its turn about the upright line. */
export type Place = { x: number; z: number; turn: number }

export type Site = Place & {
  kind: string
  /** -1 left of the road, 1 right of it. */
  side: -1 | 1
  /** The picture on its easel, and the flag of a surveyed area. */
  easel: Place
  flag: Place
  /** The spot on the road where a visitor is at the area. */
  door: { x: number; z: number }
}

export type Road = {
  sites: Site[]
  /** The end of the road, where the gates to the other regions stand. */
  end: number
}

const sideOf = (index: number): -1 | 1 => (index % 2 ? 1 : -1)
const along = (index: number) => -FIRST - index * GAP

/** Lays the areas of one region along its road. */
export function layOut(lands: Land[]): Road {
  const sites = lands.map((land, index): Site => {
    const side = sideOf(index)
    const z = along(index)
    return {
      x: side * 8.5,
      z,
      // Everything looks toward the visitor who comes down the road.
      turn: -side,
      side,
      kind: KINDS[land.area.id] ?? SPARE,
      easel: { x: side * 3.8, z: z - 3, turn: -side * 0.5 },
      flag: { x: side * 4.4, z: z + 3, turn: -side * 0.6 },
      door: { x: side * 2, z: z + 2 },
    }
  })
  return { sites, end: along(Math.max(lands.length - 1, 0)) - TAIL }
}

/** Where a visitor stands to look at an area. */
export function spotAtSite(index: number, third: boolean): Spot {
  const side = sideOf(index)
  // Between the picture and the landmark, so a body seen from behind hides neither.
  const yaw = -side * 0.64
  return {
    x: -side * 0.5,
    z: along(index) + 7,
    yaw,
    pitch: third ? 0.08 : 0.04,
    heading: yaw + Math.PI,
  }
}

/** Where a visitor stands who has just arrived. */
export const START: Spot = { x: 0, z: 0, yaw: 0, pitch: -0.04, heading: Math.PI }
