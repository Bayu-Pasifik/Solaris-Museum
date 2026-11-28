import layout from '../assets/loading/road.json'
import { useJson } from './characters'
import type { ElementTheme } from './elements'
import type { Circle, Floor, Gate, Spot } from './roam'

/*
 * The Loading Screens room, and the Unfinished Road that walks through it: a road in the sky
 * that is still being built, with a billboard for every screen. It is modeled by
 * scripts/build-road.py, which also writes the layout read here.
 *
 * The way goes along "-z". "s" is the way walked along it.
 */

export const LAYOUT = layout
const { road, deck, station, screen, card } = layout

/** One entry of public/data/loading.json, written by scripts/add-loading.mjs. */
export type Screen = {
  id: string
  name: string
  /** The part of the journey that the screen belongs to. */
  wing: string
  /** Path inside public/. */
  picture: string
  tips: { title: string; text: string }[]
}

export const useScreens = () => useJson<Screen[]>('data/loading.json', Array.isArray)

export const WINGS = [
  'Huanglong',
  'Black Shores',
  'Rinascita',
  'Honami',
  'Lahai-Roi',
  'Xuanfang',
  'Chronicles',
] as const

const THEMES: Record<(typeof WINGS)[number], ElementTheme> = {
  Huanglong: { deep: '#1f7f68', pale: '#dcf6ec', accent: '#4fc9a4' },
  'Black Shores': { deep: '#2d3f8f', pale: '#e2e7ff', accent: '#7d8cec' },
  Rinascita: { deep: '#a8502a', pale: '#ffe9d8', accent: '#ff9d5c' },
  Honami: { deep: '#a82a68', pale: '#ffe0ee', accent: '#ff6fa8' },
  'Lahai-Roi': { deep: '#17708f', pale: '#dcf3fb', accent: '#46c8ee' },
  Xuanfang: { deep: '#8f2d3a', pale: '#ffe1e3', accent: '#ff6f78' },
  Chronicles: { deep: '#6a3f9e', pale: '#efe3ff', accent: '#b48cf5' },
}
export const themeOf = ({ wing }: Screen) =>
  THEMES[wing as keyof typeof THEMES] ?? THEMES.Chronicles

/** A billboard: where it is, and how far it is turned toward who comes along the way. */
export type Stand = { s: number; x: number; turn: number }

const TURN = (station.turn * Math.PI) / 180
/** Where the road of tiles begins, after the finished ground of the arrival. */
export const ROAD_FROM = deck.length

/** Lays out one wing: its billboards, left and right in turns, and where the road ends. */
export function layOut(count: number) {
  const stands: Stand[] = Array.from({ length: count }, (_, index) => {
    const side = index % 2 ? 1 : -1
    return { s: station.first + index * station.step, x: side * station.x, turn: -side * TURN }
  })
  const last = stands[count - 1]?.s ?? station.first
  // A whole number of tiles lies between the two finished grounds.
  const rows = Math.ceil((last + 6 - ROAD_FROM) / road.tile)
  const end = ROAD_FROM + rows * road.tile
  return { stands, rows, end, length: end + deck.end }
}

export type Way = ReturnType<typeof layOut>

/** The way back to the lobby, on the ground of the arrival. */
export const EXIT: Gate = { position: [-4.2, 0, -3.6], turn: Math.PI * 0.72, open: true }

/** Where a visitor stands who arrives. */
export const START: Spot = { x: 0, z: -4, yaw: 0, pitch: 0.16, heading: Math.PI }

/** The finished ground at the end is shorter in the file than here, so the page stretches it. */
export const END_SCALE = deck.end / deck.length

/** A walker stops this far before the end, so the whole puzzle stays in sight. */
const ROOM = 16

export function floorOf({ end, length }: Way): Floor {
  // The posts of the gate over the start of the road.
  const circles: Circle[] = [-5, 5].map((x) => ({ x, z: -(ROAD_FROM - 3), radius: 0.9 }))
  return {
    gates: [EXIT],
    circles,
    far: -(length - ROOM),
    side: deck.walk,
    inside: (x, z) => {
      const s = -z
      if (s < 0.6 || s > length - ROOM) return false
      return Math.abs(x) <= (s < ROAD_FROM - 0.4 || s > end + 0.4 ? deck.walk : road.walk)
    },
  }
}

/** How far a walker stands from a billboard to look at it. */
const READING = 6.2
/** How far a walker who is seen from behind looks past a billboard, so the body does not hide it. */
const ASIDE = 0.4

/** Where a visitor stands to look at a screen. */
export function spotAtStand({ s, x, turn }: Stand, third: boolean): Spot {
  // A tall screen shows less at the sides, so the walker steps back.
  const tall = window.innerHeight > window.innerWidth
  const reach = tall ? READING + 2.4 : READING
  const nx = Math.sin(turn)
  const nz = Math.cos(turn)
  const heading = Math.atan2(-nx, -nz)
  const middle = (screen.y + card.y) / 2
  return {
    x: x + nx * reach,
    z: -s + nz * reach,
    yaw: heading + Math.PI + (third ? (tall ? ASIDE * 0.6 : ASIDE) : 0),
    pitch: third ? 0.16 : Math.atan2(middle - 1.6, reach),
    heading,
  }
}
