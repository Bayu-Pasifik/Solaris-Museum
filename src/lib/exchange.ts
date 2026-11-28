import layout from '../assets/messages/exchange.json'
import type { Contact } from './chats'
import type { ElementTheme } from './elements'
import type { Floor, Gate, Spot } from './roam'

/*
 * The Night Exchange: the chats on the roofs of a telephone city, one booth for every private chat
 * and one table for every group. It is modeled by scripts/build-exchange.py, which also writes the
 * layout read here.
 *
 * The way goes along "-z", from roof to roof over bridges. "s" is the way walked along it.
 */

export const LAYOUT = layout
const { street, booth, plaza, bridge } = layout

/** A chat as the walk lists it. */
export type Caller = { id: string; name: string; contact: Contact }

export const WINGS = ['Private', 'Group'] as const

export const wingOf = ({ contact }: Caller): (typeof WINGS)[number] =>
  contact.members === undefined ? 'Private' : 'Group'

const THEMES: Record<(typeof WINGS)[number], ElementTheme> = {
  Private: { deep: '#a82a68', pale: '#ffe0ee', accent: '#ff5fa8' },
  Group: { deep: '#1c7a4c', pale: '#dcf8e6', accent: '#45d38a' },
}
export const colorsOf = (caller: Caller) => THEMES[wingOf(caller)]

/** The colors of the lamps; a chat keeps its own. */
const LAMPS = ['#ff5fa8', '#66efff', '#b99bff', '#ffd45a', '#8dffb4', '#ff9e6d']
export const lampOf = ({ id }: Caller) =>
  LAMPS[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % LAMPS.length]

/** In the order of the names, so the signs over the roofs tell the way. */
export const compare = (a: Caller, b: Caller) => a.name.localeCompare(b.name)

export const callersOf = (contacts: Contact[]): Caller[] =>
  contacts.map((contact) => ({ id: contact.id, name: contact.name, contact }))

/** A flat part of the way: the roof of a building. */
export type Roof = {
  /** Where it begins and ends along the way. */
  from: number
  to: number
  height: number
  /** "entry" is where the visitor arrives; "end" is the last one, before the landmark. */
  kind: 'entry' | 'street' | 'plaza' | 'end'
  /** What is on it: the first index, and how many. */
  first: number
  count: number
}

export type Stand = {
  s: number
  x: number
  /** The height of the roof. */
  y: number
  /** A booth turns toward the way and toward who comes along it. */
  turn: number
  /** The radius of the table of a group; a booth has none. */
  table?: number
}

/** The heights of the roofs, again and again. */
const HEIGHTS = [1.4, 0.4, 2.2, 1.0, 0.1, 1.8, 0.7]
/** How far a booth is turned from looking back along the way, toward the way. */
const TURN = (55 * Math.PI) / 180

/** Lays out one wing: its roofs and what stands on them. */
export function layOut(list: Caller[]) {
  const groups = list[0]?.contact.members !== undefined
  const roofs: Roof[] = []
  const stands: Stand[] = []
  let s = 0
  const add = (kind: Roof['kind'], length: number, height: number, first: number, count: number) => {
    roofs.push({ from: s, to: s + length, height, kind, first, count })
    s += length + bridge.length
  }

  add('entry', plaza.length, 0, 0, 0)
  const each = groups ? 1 : booth.each
  for (let first = 0; first < list.length; first += each) {
    const on = list.slice(first, first + each)
    const height = HEIGHTS[(roofs.length - 1) % HEIGHTS.length]
    const from = s
    add(groups ? 'plaza' : 'street', groups ? plaza.length : street.length, height, first, on.length)
    on.forEach(({ contact }, index) => {
      if (groups) {
        // Wide enough for a chair for every member.
        const table = Math.min(Math.max(((contact.members ?? 0) * 0.74) / (Math.PI * 2), 1.35), 3.6)
        stands.push({ s: from + plaza.table, x: 0, y: height, turn: 0, table })
      } else {
        const side = index % 2 ? 1 : -1
        const at = from + booth.first + index * booth.step
        stands.push({ s: at, x: side * booth.x, y: height, turn: -side * TURN })
      }
    })
  }
  add('end', plaza.length, 0.6, list.length, 0)

  const end = roofs[roofs.length - 1]
  return { roofs, stands, groups, end }
}

export type Way = ReturnType<typeof layOut>

/** How wide the walkable part of a roof is, to each side. */
const walkOf = ({ kind }: Roof) => (kind === 'street' ? street.walk : plaza.walk)

/** A roof ends this far before its edge, beside the bridge. */
const EDGE = 0.45

/** The index of the roof at "s", or of the one before the bridge at "s". */
export function roofAt(roofs: Roof[], s: number) {
  let low = 0
  let high = roofs.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (roofs[middle].from <= s) low = middle
    else high = middle - 1
  }
  return low
}

/** The height of the way at "s": flat on a roof, and a gentle slope on a bridge. */
export function heightAt(roofs: Roof[], s: number) {
  const index = roofAt(roofs, s)
  const roof = roofs[index]
  const next = roofs[index + 1]
  if (s <= roof.to || !next) return roof.height
  const share = Math.min((s - roof.to) / (next.from - roof.to), 1)
  return roof.height + (next.height - roof.height) * share * share * (3 - 2 * share)
}

/** The way back to the lobby, on the roof of the arrival. */
export const EXIT: Gate = { position: [-5, 0, -3.8], turn: Math.PI * 0.72, open: true }

const ARRIVAL = 9

/** Where a visitor stands who arrives. */
export const START: Spot = { x: 0, z: -ARRIVAL, yaw: 0, pitch: 0.12, heading: Math.PI }

export const floorOf = ({ roofs, stands, groups, end }: Way): Floor => ({
  gates: [EXIT],
  circles: [
    ...stands.map(({ x, s, table }) => ({ x, z: -s, radius: table ? table + 1 : 1.2 })),
    // The posts of the gates over the roofs.
    ...roofs
      .filter(({ kind }) => kind === 'street' || kind === 'plaza')
      .flatMap(({ from }) => [-2.55, 2.55].map((x) => ({ x, z: -(from + 0.5), radius: 0.42 }))),
  ],
  far: -(end.to - 1),
  side: (groups ? plaza.walk : street.walk) + 0.8,
  inside: (x, z) => {
    const s = -z
    if (s < 1 || s > end.to - 1) return false
    const index = roofAt(roofs, s)
    const roof = roofs[index]
    // Between the end of this roof, or the start of the next one, only the bridge holds.
    const flat = s >= roof.from + (index ? EDGE : 0) && s <= roof.to - EDGE
    return Math.abs(x) <= (flat ? walkOf(roof) : bridge.walk)
  },
  height: (_, z) => heightAt(roofs, -z),
})

/** The size of the picture of a table, and the height of its middle. */
export const BOARD = { width: 2.5, height: (2.5 * 600) / 768, y: 3.15, z: 0.09 }
const READING = 4.4
/** How far a walker who is seen from behind looks past a booth, so the body does not hide it. */
const ASIDE = 0.42

/** Where a visitor stands to look at a chat: in front of its booth, or of its table. */
export function spotAtStand(at: Stand, third: boolean): Spot {
  const reach = at.table ? at.table + 3.9 : READING
  const nx = Math.sin(at.turn)
  const nz = Math.cos(at.turn)
  const heading = Math.atan2(-nx, -nz)
  // A tall screen shows less at the sides. The board of a table stands high above the walker.
  const aside = at.table ? 0 : window.innerHeight > window.innerWidth ? ASIDE * 0.6 : ASIDE
  const middle = at.table ? BOARD.y : LAYOUT.screen.y
  return {
    x: at.x + nx * reach,
    z: -at.s + nz * reach,
    yaw: heading + Math.PI + (third ? aside : 0),
    pitch: third ? 0.2 : Math.atan2(middle - 1.6, reach),
    heading,
  }
}
