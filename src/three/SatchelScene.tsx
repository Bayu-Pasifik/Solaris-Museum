import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import {
  CanvasTexture,
  Fog,
  MathUtils,
  SRGBColorSpace,
  Texture,
  type Group,
  type MeshBasicMaterial,
} from 'three'
import type { HallProps } from '../components/WingWalk'
import { playPop } from '../lib/ambience'
import { assetUrl } from '../lib/characters'
import {
  EXIT,
  floorOf,
  LAYOUT,
  layOut,
  rarityColor,
  spotAtStand,
  standAt,
  STRAP,
  type Item,
  type Stand,
} from '../lib/items'
import { gateAhead } from '../lib/roam'
import type { Room } from '../lib/rooms'
import Portal from './Portal'
import Roamer from './Roamer'
import SatchelMap, { calm, Part, Sky, useSatchelParts } from './SatchelMap'
import Sign from './Sign'

const LOBBY: Room = { name: 'Lobby', description: '', color: '#f2b843', path: '/' }
const noop = () => {}
const noRaycast = () => null
const { stands: SPEC, icon: SIZE } = LAYOUT

/** The icons that are in memory, with the number of stands that show each. */
const icons = new Map<string, { texture: Texture; image: HTMLImageElement; uses: number }>()

/** The texture of an icon, which many items share. It is freed when no stand shows it. */
function useIcon(path: string) {
  const [texture, setTexture] = useState<Texture>()
  useEffect(() => {
    let entry = icons.get(path)
    if (!entry) {
      const image = new Image()
      const made = new Texture(image)
      made.colorSpace = SRGBColorSpace
      made.anisotropy = 8
      entry = { texture: made, image, uses: 0 }
      icons.set(path, entry)
      image.src = assetUrl(path)
    }
    const used = entry
    used.uses++
    const ready = () => {
      // The first stand to see the picture hands it to the graphics card.
      if (used.texture.version === 0) used.texture.needsUpdate = true
      setTexture(used.texture)
    }
    if (used.image.complete && used.image.naturalWidth > 0) ready()
    else used.image.addEventListener('load', ready)
    return () => {
      used.image.removeEventListener('load', ready)
      if (--used.uses === 0) {
        used.texture.dispose()
        icons.delete(path)
      }
    }
  }, [path])
  return texture
}

/** A soft round light, which is colored by the rarity of what floats before it. */
function useHalo() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const g = canvas.getContext('2d')!
    const light = g.createRadialGradient(64, 64, 6, 64, 64, 64)
    light.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
    light.addColorStop(0.55, 'rgba(255, 255, 255, 0.45)')
    light.addColorStop(1, 'rgba(255, 255, 255, 0)')
    g.fillStyle = light
    g.fillRect(0, 0, 128, 128)
    const made = new CanvasTexture(canvas)
    made.colorSpace = SRGBColorSpace
    return made
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

type StandProps = {
  item: Item
  at: Stand
  /** Which of the two shapes of its line the stand has. */
  kind: string
  parts: ReturnType<typeof useSatchelParts>
  halo: Texture
  /** True at the item that the visitor is at, and at the one whose report is open. */
  awake: boolean
  onPick: () => void
}

/** One item over its stand. It rises and turns bright for who comes to it. */
function Exhibit({ item, at, kind, parts: { parts, tint }, halo, awake, onPick }: StandProps) {
  const picture = useIcon(item.picture)
  const float = useRef<Group>(null)
  const light = useRef<MeshBasicMaterial>(null)
  const risen = useRef(0)
  const { icon: height } = SPEC[at.line]
  const color = rarityColor(item.rarity)

  useEffect(() => {
    if (awake) playPop()
  }, [awake])

  useFrame(({ camera, clock }, delta) => {
    const group = float.current
    if (!group) return
    risen.current = calm()
      ? Number(awake)
      : MathUtils.damp(risen.current, Number(awake), 8, Math.min(delta, 0.05))
    const up = risen.current
    const time = calm() ? 0 : clock.elapsedTime
    const bob = Math.sin(time * 1.6 + at.s * 0.9 + at.x) * 0.06
    // A hop on the way up, as of a thing that is glad to be looked at.
    const hop = Math.sin(up * Math.PI) * 0.18
    group.position.y = height + bob + up * 0.28 + hop
    group.scale.setScalar(1 + up * 0.35)
    // It always shows its face.
    group.rotation.y = Math.atan2(camera.position.x - at.x, camera.position.z + at.s)
    if (light.current) light.current.opacity = 0.35 + up * 0.55 + Math.sin(time * 3) * up * 0.08
  })

  const click = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    // A drag that looks around also ends in a click.
    if (event.delta <= 6) onPick()
  }

  return (
    <group position={[at.x, 0, -at.s]}>
      <group rotation={[0, (at.row * 1.7 + at.x) % 0.5, 0]}>
        <Part parts={parts} name={`satchel_${kind}_paint`} />
        <Part parts={parts} name={`satchel_${kind}_tint`} material={tint(color)} />
      </group>
      <group ref={float} position={[0, height, 0]}>
        <mesh position={[0, 0, -0.04]} scale={SIZE * 1.5} raycast={noRaycast}>
          <planeGeometry />
          <meshBasicMaterial
            ref={light}
            map={halo}
            color={color}
            transparent
            opacity={0.35}
            depthWrite={false}
          />
        </mesh>
        {picture && (
          <mesh scale={SIZE} onClick={click}>
            <planeGeometry />
            <meshBasicMaterial map={picture} transparent alphaTest={0.04} />
          </mesh>
        )}
        {awake && (
          <group position={[0, SIZE * 0.64, 0]} scale={0.55}>
            <Sign title={item.name} note={item.type} shadow={color} position={[0, 0, 0]} />
          </group>
        )}
      </group>
    </group>
  )
}

/** How far along the way stands are drawn, behind and ahead of the visitor. */
const BEHIND = 12
const AHEAD = 44
/** How near a visitor must be for an item to be the one that they are at. */
const REACH = 5.2
/** How straight ahead it must be, so that it is on the screen. */
const SIGHT = 0.68

/** The walk of the Items room: over the table where a satchel has spilled. */
export default function SatchelScene({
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
}: HallProps<Item>) {
  // The list is a new one at every render, and what stands in a wing does not change.
  const key = `${items.length} ${items[0]?.id}`
  const list = useMemo(() => items, [key])
  const way = useMemo(() => layOut(list.length), [list])
  const stands = useMemo(() => list.map((_, index) => standAt(index)), [list])
  /** Where each kind begins, for the boards over the tape. One board for a row. */
  const kinds = useMemo(() => {
    const found = new Map<number, { type: string; count: number }>()
    list.forEach((item, index) => {
      if (item.type === list[index - 1]?.type) return
      const { row } = stands[index]
      const count = list.filter((other) => other.type === item.type).length
      found.set(row, { type: item.type, count })
    })
    return [...found].map(([row, kind]) => ({ ...kind, s: standAt(row * 4).s - 1 }))
  }, [list, stands])
  const floor = useMemo(() => floorOf(way), [way])
  const parts = useSatchelParts()
  const halo = useHalo()
  const [seen, setSeen] = useState<{ stands: number[]; s: number }>({ stands: [], s: 0 })
  const told = useRef('')
  const looked = useRef('')
  /** The item whose report was open last, and where the walker stood and looked then. */
  const read = useRef({ index: -1, pose: '' })
  const fog = useMemo(() => new Fog('#9a5c72', 34, 150), [])

  useFrame(({ scene }) => {
    scene.fog = fog
  })

  const onFrame: Parameters<typeof Roamer>[0]['onFrame'] = (pose, entered) => {
    const s = -pose.z
    const along = (index: number) => stands[index].s - s
    const sight = `${key} ${Math.floor(s / 3)}`
    if (looked.current !== sight) {
      looked.current = sight
      const within = stands.flatMap((_, index) =>
        along(index) > -BEHIND && along(index) < AHEAD ? index : [],
      )
      setSeen({ stands: within, s })
    }

    // The item that the walker is at: the open one, or else the one in reach and in sight that
    // is most straight ahead and close.
    const away = (index: number) => Math.hypot(stands[index].x - pose.x, along(index))
    const reaches = (index: number) => stands[index] !== undefined && away(index) < REACH
    /** How much an item is in front of the eyes: 1 straight ahead, -1 right behind. */
    const facing = (index: number) =>
      (-Math.sin(pose.yaw) * (stands[index].x - pose.x) + Math.cos(pose.yaw) * along(index)) /
      away(index)
    const score = (index: number) => facing(index) - away(index) * 0.06
    // A walker who has not moved since closing a report is still at that item.
    const still = `${key} ${pose.x} ${pose.z} ${pose.yaw}`
    if (picked !== undefined) read.current = { index: picked, pose: still }
    const last = picked ?? (read.current.pose === still ? read.current.index : -1)
    let found = reaches(last) ? last : undefined
    if (found === undefined) {
      let best = -Infinity
      // Only the rows around the walker can be in reach.
      const first = standAt(0).s
      const row = Math.floor((s - first) / SPEC.step)
      for (let index = Math.max((row - 2) * 4, 0); index < (row + 4) * 4; index++) {
        if (reaches(index) && facing(index) > SIGHT && score(index) > best) {
          best = score(index)
          found = index
        }
      }
    }
    // Away from every item, the next one along the way says where the walker is.
    const ahead = stands.findIndex((_, index) => along(index) > 0)
    const at = found ?? (ahead < 0 ? Math.max(stands.length - 1, 0) : ahead)
    const row = stands[at]?.row ?? 0
    const exit = gateAhead(pose.x, pose.z, floor.gates) !== undefined
    const words = `${key} ${row} ${found} ${exit}`
    if (told.current !== words) {
      told.current = words
      onPlace(row, found === undefined ? undefined : list[found].id, exit)
    }
    if (entered !== undefined) onExit()
  }

  const focus = near ?? picked
  const drawn = new Set(picked === undefined ? seen.stands : [...seen.stands, picked])

  return (
    <>
      <ambientLight color="#ffe3d6" intensity={1.5} />
      <directionalLight color="#ffd9a8" position={[-9, 16, 7]} intensity={1.6} />
      <directionalLight color="#a8b8ff" position={[12, 7, -9]} intensity={0.7} />

      <Sky parts={parts.parts} />
      <SatchelMap
        parts={parts.parts}
        way={way}
        roam={roam}
        wing={list[0]?.wing ?? ''}
      />

      {[...drawn].map((index) => {
        const at = stands[index]
        const item = list[index]
        if (!at || !item) return null
        const two = at.line === 'near' ? ['spool', 'buttons'] : ['matchboxes', 'books']
        return (
          <Exhibit
            key={item.id}
            item={item}
            at={at}
            kind={two[(at.row + Number(at.side > 0)) % 2]}
            parts={parts}
            halo={halo}
            awake={index === focus}
            onPick={() => {
              // An item that is chosen from afar brings the visitor to it.
              if (index !== focus) Object.assign(roam.current, spotAtStand(at, mode === 'third'))
              onPick(index)
            }}
          />
        )
      })}

      {kinds
        .filter(({ s }) => s - seen.s > -8 && s - seen.s < 60)
        .map(({ type, count, s }) => (
          <group key={type} position={[0, 4.9, -s]} scale={1.35}>
            <Sign
              solid
              title={type}
              note={`${count} ${count === 1 ? 'item' : 'items'}`}
              shadow="#f2b843"
              position={[0, 0, 0]}
            />
          </group>
        ))}

      {/* Beside the strap, so the way under it stays in sight. */}
      {seen.s < 50 && (
        <group position={[3.6, 2.1, -STRAP + 0.8]} rotation={[0, -0.3, 0]} scale={1.15}>
          <Sign
            solid
            title="The Spilled Satchel"
            note={list[0]?.wing ?? 'Items'}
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
