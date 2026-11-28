import layout from '../assets/dialogues/chatter.json'
import { useJson } from './characters'
import type { ElementTheme } from './elements'
import type { Circle, Floor, Gate, Spot } from './roam'

/*
 * The Dialogues room, and the Chatter Market that walks through it: a market street where the
 * townsfolk of each group stand before a stall and talk, and a bell tower at the end. It is
 * modeled by scripts/build-chatter.py, which also writes the layout read here.
 *
 * The way goes along "-z". "s" is the way walked along it.
 */

export const LAYOUT = layout
const { street, groups } = layout

/** One entry of public/data/dialogues.json, written by scripts/add-dialogues.mjs. */
export type Dialogue = {
  id: string
  /** Who is heard in it. */
  name: string
  /** The region it is heard in. */
  wing: string
  speakers: string[]
  /** How many conversations it has, and how many lines they have together. */
  talks: number
  lines: number
  /** One of its lines. */
  quote: string
}

/** A line that someone says. Many speakers have no name. */
export type Line = { speaker?: string; text: string }

/** The file public/data/dialogues/<id>.json: the conversations of one group. */
export type Talks = { id: string; talks: Line[][] }

export const useDialogues = () => useJson<Dialogue[]>('data/dialogues.json', Array.isArray)

export const isTalks = (data: Talks) => Array.isArray(data.talks)

export const WINGS = [
  'Huanglong',
  'Black Shores',
  'Rinascita',
  'Honami',
  'Lahai-Roi',
  'Xuanfang',
  'Wayfaring',
] as const

const THEMES: Record<(typeof WINGS)[number], ElementTheme> = {
  Huanglong: { deep: '#a8382f', pale: '#ffe6dc', accent: '#ff7a5c' },
  'Black Shores': { deep: '#33437a', pale: '#e2e8fb', accent: '#7189d8' },
  Rinascita: { deep: '#8f5a12', pale: '#fff0cf', accent: '#f2ae3c' },
  Honami: { deep: '#a82a68', pale: '#ffe0ee', accent: '#ff7fb0' },
  'Lahai-Roi': { deep: '#1f6f86', pale: '#d9f3f8', accent: '#45bcd4' },
  Xuanfang: { deep: '#2f7550', pale: '#def3e4', accent: '#5cc489' },
  Wayfaring: { deep: '#6a3f9e', pale: '#efe3ff', accent: '#a982e8' },
}
export const themeOf = ({ wing }: Pick<Dialogue, 'wing'>) =>
  THEMES[wing as keyof typeof THEMES] ?? THEMES.Wayfaring

/** In a wing the groups with the most to say come first. */
export const byTalk = (a: Dialogue, b: Dialogue) =>
  b.lines - a.lines || a.name.localeCompare(b.name)

export const noteOf = ({ talks, lines }: Dialogue) =>
  `${talks} ${talks === 1 ? 'talk' : 'talks'} · ${lines} ${lines === 1 ? 'line' : 'lines'}`

/** Where a group stands: how far along the way, and on which side of the street. */
export type Group = { s: number; side: -1 | 1 }

/** The sides take turns, so a balloon never stands right across from another one. */
export function groupAt(index: number): Group {
  return { s: groups.first + (index * groups.step) / 2, side: index % 2 ? 1 : -1 }
}

/** Free street behind the last group, and free ground before the tower. */
const AFTER = 8
const BEFORE_TOWER = 18

/** The way of one wing: where it ends, and where its tower stands. */
export function layOut(count: number) {
  const end = groupAt(Math.max(count - 1, 0)).s + AFTER
  return { count, end, length: end + BEFORE_TOWER }
}

export type Way = ReturnType<typeof layOut>

/** Where the gate of the market stands over the street. */
export const ARCH = 5.5
/** How far to the side its posts stand. */
const POSTS = 3.8

/** The way back to the lobby, beside the start of the street. */
export const EXIT: Gate = { position: [-4.4, 0, -1.6], turn: Math.PI * 0.62, open: true }

/** Where a visitor stands who arrives. */
export const START: Spot = { x: 0, z: -0.6, yaw: 0, pitch: 0.07, heading: Math.PI }

/** The sides of the square before the gate, which is wider than the street. */
const SQUARE = 5.4

export function floorOf({ end }: Way): Floor {
  const circles: Circle[] = [-POSTS, POSTS].map((x) => ({ x, z: -ARCH, radius: 0.6 }))
  return {
    gates: [EXIT],
    circles,
    far: -end,
    side: SQUARE,
    inside: (x, z) => {
      const s = -z
      if (s < -1.5 || s > end) return false
      return Math.abs(x) <= (s < ARCH + 1 ? SQUARE : street.walk)
    },
  }
}

/** How far a walker who is seen from behind looks past a group, so the body does not hide it. */
const ASIDE = 0.28

/** Where a visitor stands to listen to a group. */
export function spotAtGroup({ s, side }: Group, third: boolean): Spot {
  // A tall screen shows less at the sides, so the walker steps back, across the street.
  const tall = window.innerHeight > window.innerWidth
  // A walker who is seen from behind looks more along the street, so the camera behind them
  // stays clear of the stalls on the other side.
  const at = side * (third ? 0.1 : tall ? -1.8 : -0.9)
  const back = third ? (tall ? 4.2 : 3.5) : tall ? 3.4 : 2.7
  const x = side * groups.x
  const heading = Math.atan2(x - at, -back)
  return {
    x: at,
    z: -(s - back),
    yaw: heading + Math.PI - (third ? side * ASIDE : 0),
    pitch: third ? 0.1 : Math.atan2((tall ? 2.1 : 1.85) - 1.6, Math.hypot(x - at, back)),
    heading,
  }
}
