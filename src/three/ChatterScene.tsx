import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Fog, MathUtils, type Group } from 'three'
import type { HallProps } from '../components/WingWalk'
import { playPop } from '../lib/ambience'
import { useJson } from '../lib/characters'
import {
  EXIT,
  floorOf,
  groupAt,
  isTalks,
  LAYOUT,
  layOut,
  noteOf,
  spotAtGroup,
  themeOf,
  type Dialogue,
  type Group as Place,
  type Talks,
} from '../lib/dialogues'
import { gateAhead } from '../lib/roam'
import type { Room } from '../lib/rooms'
import { BALLOON, useBalloon, useDots } from './balloon'
import ChatterMap, { calm, hash, Part, Sky, Thing, useChatterParts } from './ChatterMap'
import Portal from './Portal'
import Roamer from './Roamer'
import Sign from './Sign'

const LOBBY: Room = { name: 'Lobby', description: '', color: '#ff9d5c', path: '/' }
const noop = () => {}
const noRaycast = () => null
const { groups: SPEC, spots: SPOTS } = LAYOUT
/** Where the stall stands behind the middle of a group. */
const STALL = SPEC.stall - SPEC.x

const STALLS = ['tea', 'fruit', 'paper', 'bread']
const FOLK = ['hat', 'bun', 'cap', 'ribbon']
const AWNINGS = ['#e4604f', '#49b3a8', '#6c80d8', '#ff9d3c', '#a86fc0', '#5fae62']
const ROBES = ['#e8695a', '#4fbfb0', '#7488e0', '#f5b13d', '#a972bd', '#72bb68', '#ef88a8', '#5aa6d8']
/** The width of a balloon in the street, and how far it hangs from its group toward the street. */
const WIDE = 3
const OUT = 0.9

/** Who of a group is saying the line that the balloon shows, and when it began. */
type Voice = { folk: number; since: number }

type FolkProps = {
  parts: ReturnType<typeof useChatterParts>
  /** Which of the folk of its group this is, and a number that makes it differ from others. */
  index: number
  seed: number
  awake: boolean
  voice: RefObject<Voice>
}

/** One of the folk. It turns to the others, and hops when it speaks. */
function Folk({ parts: { parts, tint }, index, seed, awake, voice }: FolkProps) {
  const body = useRef<Group>(null)
  const [along, back] = SPOTS[index]
  // It faces the middle of the group, with a little turn to the street.
  const face = Math.atan2(-along, -back) * 0.55
  const kind = FOLK[Math.floor(hash(seed) * FOLK.length)]
  const robe = ROBES[Math.floor(hash(seed + 17) * ROBES.length)]

  useFrame(({ clock }) => {
    const group = body.current
    if (!group) return
    if (calm()) {
      group.position.y = 0
      group.rotation.set(0, face, 0)
      return
    }
    const time = clock.elapsedTime
    const speaks = awake && voice.current.folk === index
    const since = time - voice.current.since
    // A hop at the first word, and a lively sway as long as the line lasts.
    const hop = speaks && since < 0.4 ? Math.sin((since / 0.4) * Math.PI) * 0.22 : 0
    // Of a group that nobody listens to, one after another bobs as if it talked.
    const chatter = !awake && Math.floor(time * 0.6 + hash(seed) * 3) % 3 === index
    group.position.y = hop + (chatter ? Math.abs(Math.sin(time * 7)) * 0.04 : 0)
    group.rotation.set(
      speaks ? Math.sin(time * 9) * 0.05 : 0,
      face + Math.sin(time * 0.8 + seed) * 0.08,
      speaks ? Math.sin(time * 5) * 0.07 : 0,
    )
  })

  return (
    <group position={[along, 0, back]}>
      <group ref={body}>
        <Part parts={parts} name={`chatter_${kind}_paint`} />
        <Part parts={parts} name={`chatter_${kind}_tint`} material={tint(robe)} />
      </group>
    </group>
  )
}

type ChatterProps = { dialogue: Dialogue; count: number; voice: RefObject<Voice> }

/** The balloon of a group that is listened to: its talks, one line after the other. */
function Chatter({ dialogue, count, voice }: ChatterProps) {
  const state = useJson<Talks>(`data/dialogues/${dialogue.id}.json`, isTalks)
  const [at, setAt] = useState({ talk: 0, line: 0 })
  const elapsed = useRef(0)
  const started = useRef('')
  const balloon = useRef<Group>(null)
  const shown = useRef(0)

  const talks = state.status === 'ready' ? state.data.talks : undefined
  const talk = talks?.[at.talk]
  const line = talk?.[at.line]
  // Each name keeps one of the folk; lines without a name go round the group.
  const named = line?.speaker ? dialogue.speakers.indexOf(line.speaker) : -1
  const folk = (named < 0 ? at.line : named) % count
  const text = line?.text ?? (state.status === 'error' ? dialogue.quote : '…')
  const theme = themeOf(dialogue)
  const texture = useBalloon(
    {
      speaker: line?.speaker,
      text,
      talk: talks ? `Talk ${at.talk + 1} of ${talks.length}` : '',
      from: SPOTS[folk][0] < -0.3 ? -1 : SPOTS[folk][0] > 0.3 ? 1 : 0,
    },
    theme,
  )

  useFrame(({ camera, clock, size }, delta) => {
    const key = `${at.talk} ${at.line} ${Boolean(line)}`
    if (started.current !== key) {
      started.current = key
      elapsed.current = 0
      voice.current = { folk, since: clock.elapsedTime }
    }
    const step = Math.min(delta, 0.05)
    elapsed.current += step
    // A longer line stays longer.
    if (talks && talk && elapsed.current > 2.2 + text.length * 0.05) {
      elapsed.current = 0
      setAt(
        at.line + 1 < talk.length
          ? { talk: at.talk, line: at.line + 1 }
          : { talk: (at.talk + 1) % talks.length, line: 0 },
      )
    }
    const group = balloon.current
    if (!group) return
    // It grows out of nothing, and every new line gives it a little push.
    shown.current = calm() ? 1 : MathUtils.damp(shown.current, 1, 9, step)
    const push = calm() ? 0 : Math.max(0.18 - elapsed.current, 0) * 0.5
    // A narrow screen gets a smaller balloon, so it fits.
    const fits = MathUtils.clamp((size.width / size.height) * 1.2, 0.82, 1)
    group.scale.setScalar((shown.current + push) * fits)
    // It faces the camera. The group it belongs to is turned toward the street.
    const parent = group.parent
    if (!parent) return
    const place = parent.position
    const turned = parent.rotation.y
    group.rotation.y = Math.atan2(camera.position.x - place.x, camera.position.z - place.z) - turned
  })

  return (
    <group ref={balloon} position={[0, SPEC.balloon, OUT]} scale={0}>
      <mesh raycast={noRaycast} renderOrder={2}>
        <planeGeometry args={[WIDE, (WIDE * BALLOON.height) / BALLOON.width]} />
        <meshBasicMaterial map={texture} transparent alphaTest={0.02} fog={false} />
      </mesh>
    </group>
  )
}

type CrowdProps = {
  dialogue: Dialogue
  at: Place
  index: number
  parts: ReturnType<typeof useChatterParts>
  /** True at the group that the visitor is at, and at the one whose report is open. */
  awake: boolean
  /** True when the group is near enough to read who it is. */
  named: boolean
  onPick: () => void
}

/** One group of folk before its stall. */
function Crowd({ dialogue, at, index, parts, awake, named, onPick }: CrowdProps) {
  const dots = useRef<Group>(null)
  const voice = useRef<Voice>({ folk: -1, since: 0 })
  const theme = themeOf(dialogue)
  const picture = useDots(theme.deep)
  const seed = Number(dialogue.id)
  const count = Math.min(Math.max(dialogue.speakers.length, 2), SPOTS.length)
  const stall = STALLS[index % STALLS.length]
  const awning = AWNINGS[(index * 5 + seed) % AWNINGS.length]

  useEffect(() => {
    if (awake) playPop()
  }, [awake])

  useFrame(({ camera, clock }) => {
    const group = dots.current
    if (!group) return
    const time = calm() ? 0 : clock.elapsedTime
    group.position.y = 2.15 + Math.sin(time * 2 + seed) * 0.08
    const x = at.side * SPEC.x
    group.rotation.y =
      Math.atan2(camera.position.x - x, camera.position.z + at.s) + (at.side * Math.PI) / 2
  })

  const click = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    // A drag that looks around also ends in a click.
    if (event.delta <= 6) onPick()
  }

  return (
    // The front of a group is its +z side, which is turned to the street.
    <group position={[at.side * SPEC.x, 0, -at.s]} rotation={[0, (-at.side * Math.PI) / 2, 0]}>
      <group position={[0, 0, -STALL]}>
        <Thing parts={parts.parts} name={stall} />
        <Part
          parts={parts.parts}
          name={`chatter_${stall}_tint`}
          material={parts.tint(awning)}
        />
      </group>
      <Part parts={parts.parts} name="chatter_table_paint" />
      {Array.from({ length: count }, (_, folk) => (
        <Folk
          key={folk}
          parts={parts}
          index={folk}
          seed={seed * 3 + folk}
          awake={awake}
          voice={voice}
        />
      ))}
      {/* An unseen box around the group takes the clicks, which is easier to hit than a face. */}
      <mesh position={[0, 0.9, 0]} onClick={click}>
        <boxGeometry args={[2.5, 1.8, 1.6]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {awake ? (
        <Chatter key={dialogue.id} dialogue={dialogue} count={count} voice={voice} />
      ) : (
        <>
          {/* The dots, and over them who is talking. Both turn to the camera. */}
          <group ref={dots} position={[0, 2.15, 0]}>
            <mesh raycast={noRaycast}>
              <planeGeometry args={[0.75, 0.6]} />
              <meshBasicMaterial map={picture} transparent alphaTest={0.02} />
            </mesh>
            {named && (
              <group position={[0, 0.62, 0]} scale={0.8}>
                <Sign
                  solid
                  title={dialogue.name}
                  note={noteOf(dialogue)}
                  shadow={theme.accent}
                  position={[0, 0, 0]}
                />
              </group>
            )}
          </group>
        </>
      )}
    </group>
  )
}

/** How far along the way groups are drawn, behind and ahead of the visitor. */
const BEHIND = 14
const AHEAD = 42
/** How far ahead their names are shown. */
const NAMED = 17
/** How near a visitor must be for a group to be the one that they are at. */
const REACH = 7
/** How straight ahead its balloon must be, so that it is on the screen. */
const SIGHT = 0.78

/** The walk of the Dialogues room: a market street full of talk. */
export default function ChatterScene({
  items,
  mode,
  roam,
  hero,
  insets,
  picked,
  near,
  onPlace,
  onPick,
  onExit,
}: HallProps<Dialogue>) {
  // The list is a new one at every render, and what stands in a wing does not change.
  const key = `${items.length} ${items[0]?.id}`
  const list = useMemo(() => items, [key])
  const way = useMemo(() => layOut(list.length), [list])
  const places = useMemo(() => list.map((_, index) => groupAt(index)), [list])
  const floor = useMemo(() => floorOf(way), [way])
  const parts = useChatterParts()
  const [seen, setSeen] = useState<{ groups: number[]; s: number }>({ groups: [], s: 0 })
  const told = useRef('')
  const looked = useRef('')
  /** The group whose report was open last, and where the walker stood and looked then. */
  const read = useRef({ index: -1, pose: '' })
  const fog = useMemo(() => new Fog('#e2eee6', 40, 150), [])

  useFrame(({ scene }) => {
    scene.fog = fog
  })

  const onFrame: Parameters<typeof Roamer>[0]['onFrame'] = (pose, entered) => {
    const s = -pose.z
    const along = (index: number) => places[index].s - s
    const sight = `${key} ${Math.floor(s / 3)}`
    if (looked.current !== sight) {
      looked.current = sight
      const within = places.flatMap((_, index) =>
        along(index) > -BEHIND && along(index) < AHEAD ? index : [],
      )
      setSeen({ groups: within, s })
    }

    // The group that the walker is at: the open one, or else the one in reach and in sight that
    // is most straight ahead and close.
    const across = (index: number) => places[index].side * SPEC.x - pose.x
    const away = (index: number) => Math.hypot(across(index), along(index))
    const reaches = (index: number) => places[index] !== undefined && away(index) < REACH
    /** How much its balloon is in front of the eyes: 1 straight ahead, -1 right behind. */
    const facing = (index: number) => {
      const side = places[index].side * (SPEC.x - OUT) - pose.x
      const ahead = -Math.sin(pose.yaw) * side + Math.cos(pose.yaw) * along(index)
      return ahead / Math.hypot(side, along(index))
    }
    const score = (index: number) => facing(index) - away(index) * 0.06
    // A walker who has not moved since closing a report is still at that group.
    const still = `${key} ${pose.x} ${pose.z} ${pose.yaw}`
    if (picked !== undefined) read.current = { index: picked, pose: still }
    const last = picked ?? (read.current.pose === still ? read.current.index : -1)
    let found = reaches(last) ? last : undefined
    if (found === undefined) {
      let best = -Infinity
      for (let index = 0; index < places.length; index++) {
        if (reaches(index) && facing(index) > SIGHT && score(index) > best) {
          best = score(index)
          found = index
        }
      }
    }
    // Away from every group, the next one along the way says where the walker is.
    const ahead = places.findIndex((_, index) => along(index) > 0)
    const row = found ?? (ahead < 0 ? Math.max(places.length - 1, 0) : ahead)
    const exit = gateAhead(pose.x, pose.z, floor.gates) !== undefined
    const words = `${key} ${row} ${found} ${exit}`
    if (told.current !== words) {
      told.current = words
      onPlace(row, found === undefined ? undefined : list[found].id, exit)
    }
    if (entered !== undefined) onExit()
  }

  const focus = near ?? picked
  const drawn = new Set(picked === undefined ? seen.groups : [...seen.groups, picked])

  return (
    <>
      <ambientLight color="#fff2e4" intensity={1.7} />
      <directionalLight color="#ffe6bd" position={[-8, 14, 6]} intensity={1.5} />
      <directionalLight color="#b8d4ff" position={[11, 8, -8]} intensity={0.6} />

      <Sky parts={parts.parts} />
      <ChatterMap parts={parts.parts} way={way} roam={roam} />

      {[...drawn].map((index) => {
        const at = places[index]
        const dialogue = list[index]
        if (!at || !dialogue) return null
        const ahead = at.s - seen.s
        return (
          <Crowd
            key={dialogue.id}
            dialogue={dialogue}
            at={at}
            index={index}
            parts={parts}
            awake={index === focus}
            named={ahead > -4 && ahead < NAMED}
            onPick={() => {
              // A group that is chosen from afar brings the visitor to it.
              if (index !== focus) Object.assign(roam.current, spotAtGroup(at, mode === 'third'))
              onPick(index)
            }}
          />
        )
      })}

      {/* Over the gate of the market. */}
      {seen.s < 40 && (
        <group position={[0, 5.75, -5.4]} scale={1.5}>
          <Sign
            solid
            title="The Chatter Market"
            note={list[0]?.wing ?? 'Dialogues'}
            shadow="#e4604f"
            position={[0, 0, 0]}
          />
        </group>
      )}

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

      <Roamer
        roam={roam}
        third={mode === 'third'}
        hero={hero}
        floor={floor}
        insets={insets}
        onFrame={onFrame}
      />
    </>
  )
}
