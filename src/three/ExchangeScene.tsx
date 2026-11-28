import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import {
  AdditiveBlending,
  CanvasTexture,
  Fog,
  MathUtils,
  QuadraticBezierCurve3,
  Quaternion,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
} from 'three'
import type { HallProps } from '../components/WingWalk'
import { playPop, playRing } from '../lib/ambience'
import { assetUrl } from '../lib/characters'
import {
  BOARD,
  colorsOf,
  EXIT,
  floorOf,
  lampOf,
  LAYOUT,
  layOut,
  spotAtStand,
  type Caller,
  type Stand,
} from '../lib/exchange'
import { gateAhead } from '../lib/roam'
import type { Room } from '../lib/rooms'
import { drawContact } from './contactFace'
import ExchangeMap, { calm, Part, Table, Thing, useExchangeParts } from './ExchangeMap'
import { fit, HEIGHT, INK, WIDTH, write } from './lettering'
import Portal from './Portal'
import Roamer from './Roamer'
import Sign from './Sign'

const LOBBY: Room = { name: 'Lobby', description: '', color: '#c77dff', path: '/' }
const noop = () => {}
const noRaycast = () => null
const turned = new Quaternion()
const { screen: SCREEN, sky: SKY, pivots } = LAYOUT
const HANDSET = pivots.ex_booth_move as [number, number, number]

/** The card of a chat, with its face as soon as that has arrived. */
function useFace(caller: Caller) {
  const [texture, setTexture] = useState<CanvasTexture>()
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const g = canvas.getContext('2d')!
    const theme = colorsOf(caller)
    drawContact(g, caller.contact, theme)
    const face = new CanvasTexture(canvas)
    face.colorSpace = SRGBColorSpace
    face.anisotropy = 8
    setTexture(face)

    const image = new Image()
    image.onload = () => {
      drawContact(g, caller.contact, theme, image)
      face.needsUpdate = true
    }
    if (caller.contact.avatar) image.src = assetUrl(caller.contact.avatar)
    return () => {
      image.onload = null
      face.dispose()
    }
  }, [caller.id])
  return texture
}

const BUBBLE = { width: 640, height: 300 }

/** A speech bubble with the first words of a chat; before they come, it shows that one types. */
function drawBubble(g: CanvasRenderingContext2D, text: string | undefined, dots: number) {
  const { width, height } = BUBBLE
  g.clearRect(0, 0, width, height)
  g.lineWidth = 10
  g.strokeStyle = INK
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.roundRect(8, 8, width - 16, height - 80, 60)
  g.fill()
  g.stroke()
  g.beginPath()
  g.moveTo(150, height - 77)
  g.lineTo(112, height - 8)
  g.lineTo(250, height - 77)
  g.fill()
  g.stroke()
  g.fillRect(150, height - 90, 96, 16)

  const middle = (height - 64) / 2
  if (text === undefined) {
    for (let index = 0; index < 3; index++) {
      g.fillStyle = index === dots ? '#c77dff' : '#c9c4e6'
      g.beginPath()
      g.arc(width / 2 + (index - 1) * 96, middle - (index === dots ? 16 : 0), 28, 0, Math.PI * 2)
      g.fill()
    }
    return
  }
  const style = { weight: '700', size: 50, smallest: 34, width: width - 90, most: 3 }
  write(g, [{ ...fit(g, text, style), color: INK }], width / 2, middle, width - 90)
}

/** The seconds that a chat types before its words show. */
const TYPING = 1.3

function Bubble({ caller, at }: { caller: Caller; at: [number, number, number] }) {
  const body = useRef<Group>(null)
  const age = useRef(0)
  const drawn = useRef('')
  const { canvas, texture } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = BUBBLE.width
    canvas.height = BUBBLE.height
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return { canvas, texture }
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  const { preview, description, members } = caller.contact
  const words = (preview || description || (members ? `${members} people here` : 'Hello?')).replace(
    /<\/?s>/g,
    '',
  )

  useFrame(({ camera }, delta) => {
    if (!body.current) return
    const still = calm()
    age.current += Math.min(delta, 0.05)
    const typing = !still && age.current < TYPING
    const dots = typing ? Math.floor(age.current * 6) % 3 : -1
    const state = `${caller.id} ${typing} ${dots}`
    if (drawn.current !== state) {
      if (!typing && drawn.current && !still) playPop()
      drawn.current = state
      drawBubble(canvas.getContext('2d')!, typing ? undefined : words, dots)
      texture.needsUpdate = true
    }
    // It pops open, and again when the words come.
    const since = typing ? age.current : age.current - TYPING
    const pop = still ? 1 : 1 - Math.exp(-since * 9) * Math.cos(since * 13)
    body.current.scale.setScalar(0.35 + pop * 0.65)
    // It faces the eye, however its booth is turned.
    body.current.parent!.getWorldQuaternion(turned).invert()
    body.current.quaternion.copy(turned.multiply(camera.quaternion))
  })

  return (
    <group ref={body} position={at}>
      <mesh position={[0.4, 0, 0]} raycast={noRaycast} renderOrder={2}>
        <planeGeometry args={[2.2, (2.2 * BUBBLE.height) / BUBBLE.width]} />
        <meshBasicMaterial map={texture} transparent depthTest={false} fog={false} />
      </mesh>
    </group>
  )
}

const PULSES = [0, 1, 2]

/** The call to the other end: a line of light from a lamp up to a window of the city above. */
function Call({ at, color }: { at: Stand; color: string }) {
  const ring = useRef<Group>(null)
  const pulses = useRef<(Mesh | null)[]>([])
  const age = useRef(0)
  const { curve, geometry, end } = useMemo(() => {
    const side = at.x > 0 ? -1 : 1
    const from = new Vector3(at.x, at.y + (at.table ? 4.9 : 4.05), -at.s)
    const end = new Vector3(side * (7 + (at.s % 9)), SKY - 15, -at.s - 24)
    const bow = new Vector3(from.x, end.y - 6, from.z - 4)
    const curve = new QuadraticBezierCurve3(from, bow, end)
    return { curve, end, geometry: new TubeGeometry(curve, 60, 0.045, 5) }
  }, [at])
  useEffect(() => () => geometry.dispose(), [geometry])

  useFrame(({ camera, clock }, delta) => {
    const still = calm()
    age.current += Math.min(delta, 0.05)
    const reach = still ? 1 : MathUtils.smoothstep(age.current, 0, TYPING)
    // The line grows from the lamp upward.
    const count = geometry.index?.count ?? 0
    geometry.setDrawRange(0, Math.floor((reach * count) / 30) * 30)
    pulses.current.forEach((pulse, index) => {
      if (!pulse) return
      pulse.visible = reach >= 1 && !still
      curve.getPoint((clock.elapsedTime * 0.55 + index / PULSES.length) % 1, pulse.position)
    })
    // The window that answers: rings of light that spread.
    const answer = ring.current
    if (!answer) return
    answer.visible = reach >= 1
    answer.quaternion.copy(camera.quaternion)
    answer.children.forEach((child, index) => {
      const share = still ? index / 3 : (clock.elapsedTime * 0.7 + index / 3) % 1
      child.scale.setScalar(0.6 + share * 3.2)
      ;((child as Mesh).material as MeshBasicMaterial).opacity = 0.9 * (1 - share)
    })
  })

  return (
    <>
      <mesh geometry={geometry} raycast={noRaycast}>
        <meshBasicMaterial color={color} fog={false} />
      </mesh>
      {PULSES.map((index) => (
        <mesh
          key={index}
          ref={(item) => {
            pulses.current[index] = item
          }}
          visible={false}
          raycast={noRaycast}
        >
          <icosahedronGeometry args={[0.24, 1]} />
          <meshBasicMaterial color="#ffffff" fog={false} />
        </mesh>
      ))}
      <group ref={ring} position={end} visible={false}>
        {PULSES.map((index) => (
          <mesh key={index} raycast={noRaycast}>
            <ringGeometry args={[0.8, 1, 40]} />
            <meshBasicMaterial
              color={color}
              transparent
              depthWrite={false}
              fog={false}
              blending={AdditiveBlending}
            />
          </mesh>
        ))}
      </group>
    </>
  )
}

type ChatProps = {
  caller: Caller
  at: Stand
  parts: ReturnType<typeof useExchangeParts>
  painted: boolean
  awake: boolean
  onPick: () => void
}

/** One chat on its roof: a booth that rings, or the table of a group. */
function Chat({ caller, at, parts: { parts, tint }, painted, awake, onPick }: ChatProps) {
  const handset = useRef<Group>(null)
  const age = useRef(0)
  // The lamp of the chat that wakes shines white.
  const lamp = tint(awake ? '#ffffff' : lampOf(caller))

  useFrame(({ clock }, delta) => {
    const thing = handset.current
    if (!thing) return
    age.current = awake ? age.current + Math.min(delta, 0.05) : 0
    const [x, y, z] = HANDSET
    if (calm() || !awake) {
      thing.position.set(x, y, z)
      thing.rotation.set(0, 0, 0)
      return
    }
    const time = clock.elapsedTime
    // It rattles while it rings, and then it comes off the hook toward the visitor.
    const lift = MathUtils.smoothstep(age.current, TYPING - 0.1, TYPING + 0.5)
    const rattle = (1 - lift) * Math.sin(time * 55) * (Math.sin(time * 7) > 0 ? 1 : 0.2)
    // To the side, so it does not hide the picture.
    thing.position.set(
      x + lift * 0.95,
      y + Math.abs(rattle) * 0.05 + lift * (0.2 + Math.sin(time * 2.2) * 0.07),
      z + lift * 0.45,
    )
    thing.rotation.set(0, lift * Math.sin(time * 1.3) * 0.4, rattle * 0.14 + lift * 0.5)
  })

  return (
    <group position={[at.x, at.y, -at.s]} rotation={[0, at.turn, 0]}>
      {at.table ? (
        <>
          <Table parts={parts} at={at} members={caller.contact.members ?? 0} />
          <Thing parts={parts} name="ex_post" />
          <Part mesh={parts.get('ex_post_tint')} material={lamp} />
        </>
      ) : (
        <>
          <Thing parts={parts} name="ex_booth" />
          <Part mesh={parts.get('ex_booth_tint')} material={lamp} />
          <group ref={handset} position={HANDSET}>
            <Part mesh={parts.get('ex_booth_move')} />
          </group>
        </>
      )}
      {/* Far away the screen stays dark, so only close cards are painted. */}
      {painted && <Picture caller={caller} table={Boolean(at.table)} onPick={onPick} />}
      {awake && <Bubble caller={caller} at={at.table ? [2.3, 3.9, 0] : [0, 3.45, 0.75]} />}
    </group>
  )
}

/** The card on the screen of a booth, or on the board of a table. */
function Picture({ caller, table, onPick }: { caller: Caller; table: boolean; onPick: () => void }) {
  const texture = useFace(caller)
  if (!texture) return null
  const { width, height, y, z } = table ? BOARD : SCREEN
  // The board of a table is read from both sides.
  return (
    <>
      {(table ? [0, Math.PI] : [0]).map((turn) => (
        <group key={turn} rotation={[0, turn, 0]}>
          <mesh
            position={[0, y, z]}
            onClick={(event: ThreeEvent<MouseEvent>) => {
              event.stopPropagation()
              // A drag that looks around also ends in a click.
              if (event.delta <= 6) onPick()
            }}
          >
            <planeGeometry args={[width, height]} />
            <meshBasicMaterial map={texture} />
          </mesh>
        </group>
      ))}
    </>
  )
}

/** How far along the way chats are drawn, behind and ahead of the visitor. */
const BEHIND = 26
const AHEAD = 80
/** How far a card is painted, in each direction. */
const PAINTED = 34

const letter = (caller: Caller) => caller.name.charAt(0).toUpperCase()

/** The walk of the Messages room: over the roofs of the telephone city. */
export default function ExchangeScene({
  items,
  mode,
  roam,
  hero,
  insets,
  near,
  picked,
  onPlace,
  onPick,
  onExit,
}: HallProps<Caller>) {
  // The list is a new one at every render, and what stands in a wing does not change.
  const key = `${items.length} ${items[0]?.id}`
  const callers = useMemo(() => items, [key])
  const way = useMemo(() => layOut(callers), [callers])
  const floor = useMemo(() => floorOf(way), [way])
  const parts = useExchangeParts()
  const [seen, setSeen] = useState<{ stands: number[]; painted: number[]; s: number }>({
    stands: [],
    painted: [],
    s: 0,
  })
  const told = useRef('')
  const looked = useRef('')
  const fog = useMemo(() => new Fog('#3b2474', 34, 150), [])

  useFrame(({ scene }) => {
    scene.fog = fog
  })
  useFrame(({ camera }) => {
    // The sky and the town above are far away.
    if (camera.far < 600) {
      camera.far = 600
      camera.updateProjectionMatrix()
    }
  })

  const onFrame: Parameters<typeof Roamer>[0]['onFrame'] = (pose, entered) => {
    const s = -pose.z
    const along = (index: number) => way.stands[index].s - s
    const stands = way.stands.flatMap((_, index) =>
      along(index) > -BEHIND && along(index) < AHEAD ? index : [],
    )
    const painted = stands.filter((index) => Math.abs(along(index)) < PAINTED)
    const sight = `${key} ${stands.join()} ${painted.join()} ${Math.floor(s / 4)}`
    if (looked.current !== sight) {
      looked.current = sight
      setSeen({ stands, painted, s })
    }

    // The chat that the walker is at: the open one, or else the one in reach that is most
    // straight ahead.
    const away = (index: number) => Math.hypot(way.stands[index].x - pose.x, along(index))
    const reaches = (index: number) =>
      way.stands[index] !== undefined && away(index) < (way.stands[index].table ?? 0) + 5
    /** How much a chat is in front of the eyes: 1 straight ahead, -1 right behind. */
    const facing = (index: number) =>
      (-Math.sin(pose.yaw) * (way.stands[index].x - pose.x) + Math.cos(pose.yaw) * along(index)) /
      away(index)
    const found =
      picked !== undefined && reaches(picked)
        ? picked
        : stands.filter(reaches).sort((a, b) => facing(b) - facing(a))[0]
    // Away from every chat, the next one along the way says where the walker is.
    const row = found ?? stands.find((index) => along(index) > 0) ?? stands[stands.length - 1] ?? 0
    const exit = gateAhead(pose.x, pose.z, floor.gates) !== undefined
    const words = `${key} ${row} ${found} ${exit}`
    if (told.current !== words) {
      told.current = words
      onPlace(row, found === undefined ? undefined : callers[found].id, exit)
    }
    if (entered !== undefined) onExit()
  }

  const focus = near ?? picked
  const woken = focus === undefined ? undefined : callers[focus]?.id

  // The telephone of the chat that wakes rings.
  useEffect(() => {
    if (woken) playRing()
  }, [woken])

  const drawn = new Set(picked === undefined ? seen.stands : [...seen.stands, picked])
  const painted = new Set(picked === undefined ? seen.painted : [...seen.painted, picked])
  const roofs = way.roofs.filter(
    (roof) =>
      (roof.kind === 'street' || roof.kind === 'plaza') && Math.abs(roof.from - seen.s) < 70,
  )
  const calling = focus === undefined ? undefined : way.stands[focus]

  return (
    <>
      <ambientLight color="#b7a6ff" intensity={1.5} />
      <directionalLight color="#ffd0e6" position={[-8, 16, 6]} intensity={1.5} />
      <directionalLight color="#6fe6ff" position={[12, 8, -10]} intensity={0.8} />

      <ExchangeMap parts={parts.parts} way={way} roam={roam} />

      {[...drawn].map((index) => {
        const at = way.stands[index]
        const caller = callers[index]
        if (!at || !caller) return null
        return (
          <Chat
            key={caller.id}
            caller={caller}
            at={at}
            parts={parts}
            painted={painted.has(index)}
            awake={index === focus}
            onPick={() => {
              // A chat that is chosen from afar brings the visitor in front of it.
              if (index !== focus) Object.assign(roam.current, spotAtStand(at, mode === 'third'))
              onPick(index)
            }}
          />
        )
      })}

      {calling && callers[focus!] && (
        <Call key={callers[focus!].id} at={calling} color={lampOf(callers[focus!])} />
      )}

      {roofs.map((roof) => {
        const first = callers[roof.first]
        const last = callers[roof.first + roof.count - 1]
        if (!first || !last) return null
        const range =
          letter(first) === letter(last) ? letter(first) : `${letter(first)} – ${letter(last)}`
        return (
          <group key={roof.from} position={[0, roof.height + 5.05, -(roof.from + 0.5)]} scale={2}>
            <Sign
              solid
              title={way.groups ? first.name : range}
              note={way.groups ? `${first.contact.members} people` : `${roof.count} lines`}
              shadow={lampOf(first)}
              position={[0, 0, 0]}
            />
          </group>
        )
      })}

      {seen.s < 60 && (
        <group position={[5.6, 2.3, -17]} rotation={[0, -0.35, 0]} scale={1.5}>
          <Sign
            solid
            title="The Night Exchange"
            note={way.groups ? 'Group lines' : 'Private lines'}
            shadow="#c77dff"
            position={[0, 0, 0]}
          />
        </group>
      )}

      {way.end.to - seen.s < 90 && (
        <group position={[-4.4, way.end.height + 2.2, -(way.end.to - 1)]} scale={1.8}>
          <Sign
            solid
            title={way.groups ? 'The Great Bell' : 'The Operator'}
            note="The end of the line"
            shadow="#ffd45a"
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
