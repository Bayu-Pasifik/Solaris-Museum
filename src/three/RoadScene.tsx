import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import {
  CanvasTexture,
  Fog,
  LinearMipmapLinearFilter,
  MathUtils,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  type Group,
} from 'three'
import type { HallProps } from '../components/WingWalk'
import { playPop } from '../lib/ambience'
import { assetUrl } from '../lib/characters'
import {
  EXIT,
  floorOf,
  LAYOUT,
  layOut,
  spotAtStand,
  themeOf,
  type Screen,
  type Stand,
} from '../lib/loading'
import { gateAhead } from '../lib/roam'
import type { Room } from '../lib/rooms'
import { CARD, drawCard } from './loadingFace'
import LoadingMap, { calm, missingAt, Sky, Thing, useFront, useRoadParts, Part } from './LoadingMap'
import Portal from './Portal'
import Roamer from './Roamer'
import Sign from './Sign'

const LOBBY: Room = { name: 'Lobby', description: '', color: '#ff7a68', path: '/' }
const noop = () => {}
const { screen: SCREEN, card: BELOW } = LAYOUT

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

/*
 * A picture that loads: it begins as a few big blocks and gets sharper, under a ring of dots
 * that turns.
 */
const FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 cover;
  uniform float wide;
  uniform float sharp;
  uniform float time;
  varying vec2 vUv;

  void main() {
    float cells = mix(10.0, wide, pow(sharp, 3.0));
    vec2 grid = vec2(cells, cells * 9.0 / 16.0);
    vec2 at = sharp < 1.0 ? (floor(vUv * grid) + 0.5) / grid : vUv;
    vec2 uv = (at - 0.5) * cover + 0.5;
    vec4 color = sharp < 1.0
      ? textureLod(map, uv, max(log2(wide / cells), 0.0))
      : texture(map, uv);

    float waiting = 1.0 - smoothstep(0.7, 1.0, sharp);
    color.rgb = mix(color.rgb, vec3(0.02, 0.016, 0.08), waiting * 0.35);
    vec2 middle = (vUv - 0.5) * vec2(16.0 / 9.0, 1.0);
    for (int dot = 0; dot < 10; dot++) {
      float angle = float(dot) * 0.6283 - time * 4.0;
      float size = 0.034 - float(dot) * 0.0025;
      float inside = 1.0 - smoothstep(size - 0.004, size, length(middle - 0.17 * vec2(cos(angle), sin(angle))));
      color.rgb = mix(color.rgb, vec3(1.0), inside * waiting);
    }
    gl_FragColor = vec4(color.rgb, 1.0);
    #include <colorspace_fragment>
  }
`

/** The picture of a screen, as soon as it has arrived. */
function usePicture(path: string) {
  const [texture, setTexture] = useState<Texture>()
  useEffect(() => {
    const image = new Image()
    let made: Texture | undefined
    image.onload = () => {
      made = new Texture(image)
      made.colorSpace = SRGBColorSpace
      made.minFilter = LinearMipmapLinearFilter
      made.anisotropy = 8
      made.needsUpdate = true
      setTexture(made)
    }
    image.src = assetUrl(path)
    return () => {
      image.onload = null
      made?.dispose()
    }
  }, [path])
  return texture
}

/** Meters at which a picture begins to load, and at which it is whole. */
const FAR = 28
const CLOSE = 12
/** The seconds that one tip stays on the card of the screen that the visitor is at. */
const TIP = 8

type FaceProps = {
  screen: Screen
  at: Stand
  roam: RefObject<{ x: number; z: number }>
  awake: boolean
  open: boolean
  onPick: () => void
}

/** The picture of a billboard and the card with a tip below it. */
function Face({ screen, at, roam, awake, open, onPick }: FaceProps) {
  const picture = usePicture(screen.picture)
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          map: { value: null },
          cover: { value: new Vector2(1, 1) },
          wide: { value: 1280 },
          sharp: { value: 0 },
          time: { value: 0 },
        },
      }),
    [],
  )
  const card = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = CARD.width
    canvas.height = CARD.height
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    return { g: canvas.getContext('2d')!, texture }
  }, [])
  useEffect(
    () => () => {
      material.dispose()
      card.texture.dispose()
    },
    [material, card],
  )
  useEffect(() => {
    if (!picture) return
    const image = picture.image as HTMLImageElement
    const shape = image.width / image.height / (16 / 9)
    material.uniforms.map.value = picture
    material.uniforms.wide.value = image.width
    // A picture of another shape fills the frame, and its sides are cut.
    material.uniforms.cover.value.set(Math.min(1 / shape, 1), Math.min(shape, 1))
  }, [picture, material])

  const age = useRef(0)
  const drawn = useRef('')
  useFrame(({ clock }, delta) => {
    const step = Math.min(delta, 0.05)
    const away = Math.hypot(at.x - roam.current.x, -at.s - roam.current.z)
    const goal = !picture
      ? 0
      : open
        ? 1
        : MathUtils.clamp((FAR - away) / (FAR - CLOSE), 0, 1)
    const uniforms = material.uniforms
    const before = uniforms.sharp.value as number
    // It loads at its own pace, however fast the visitor comes.
    const sharp = calm()
      ? picture
        ? 1
        : 0
      : before + MathUtils.clamp(goal - before, -step * 1.5, step * 0.75)
    uniforms.sharp.value = sharp
    uniforms.time.value = clock.elapsedTime
    if (awake && before < 1 && sharp >= 1) playPop()

    age.current = awake ? age.current + step : 0
    const tip = Math.floor(age.current / TIP) % Math.max(screen.tips.length, 1)
    const percent = sharp >= 1 ? 100 : Math.min(Math.round(sharp * 20) * 5, 99)
    const state = `${tip} ${percent}`
    if (drawn.current !== state) {
      drawn.current = state
      drawCard(card.g, screen, themeOf(screen), tip, percent)
      card.texture.needsUpdate = true
    }
  })

  const click = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    // A drag that looks around also ends in a click.
    if (event.delta <= 6) onPick()
  }

  return (
    <>
      <mesh position={[0, SCREEN.y, SCREEN.z]} material={material} onClick={click}>
        <planeGeometry args={[SCREEN.width, SCREEN.height]} />
      </mesh>
      <mesh position={[0, BELOW.y, BELOW.z]} onClick={click}>
        <planeGeometry args={[BELOW.width, BELOW.height]} />
        <meshBasicMaterial map={card.texture} />
      </mesh>
    </>
  )
}

type BillboardProps = FaceProps & {
  parts: ReturnType<typeof useRoadParts>
  front: RefObject<number>
  painted: boolean
}

/** One billboard, which rises into place with the road. */
function Billboard({ parts: { parts, tint }, front, painted, ...face }: BillboardProps) {
  const body = useRef<Group>(null)
  const { at, screen, awake } = face
  useFrame(() => {
    const group = body.current
    if (!group) return
    // It stands a little further than the tiles, so it is up when they get there.
    const missing = face.open ? 0 : missingAt(at.s - 13, front.current)
    group.visible = missing < 1
    group.position.y = -missing * missing * 9
  })

  return (
    <group position={[at.x, 0, -at.s]} rotation={[0, at.turn, 0]}>
      <group ref={body}>
        <Thing parts={parts} name="road_frame" />
        <Part
          parts={parts}
          name="road_frame_tint"
          material={tint(awake ? '#ffffff' : themeOf(screen).accent)}
        />
        {/* Far away the frame stays empty, so only close pictures are loaded. */}
        {painted && <Face {...face} />}
      </group>
    </group>
  )
}

/** How far along the way billboards are drawn, behind and ahead of the visitor. */
const BEHIND = 22
const AHEAD = 75
/** How far a picture is loaded, in each direction. */
const PAINTED = 36

/** The walk of the Loading Screens room: along the road that is still being built. */
export default function RoadScene({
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
}: HallProps<Screen>) {
  // The list is a new one at every render, and what stands in a wing does not change.
  const key = `${items.length} ${items[0]?.id}`
  const screens = useMemo(() => items, [key])
  const way = useMemo(() => layOut(screens.length), [screens])
  const floor = useMemo(() => floorOf(way), [way])
  const parts = useRoadParts()
  const front = useFront(roam)
  const [seen, setSeen] = useState<{ stands: number[]; painted: number[]; s: number }>({
    stands: [],
    painted: [],
    s: 0,
  })
  const told = useRef('')
  const looked = useRef('')
  const fog = useMemo(() => new Fog('#f2d5dc', 40, 170), [])

  useFrame(({ scene }) => {
    scene.fog = fog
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

    // The screen that the walker is at: the open one, or else the one in reach that is most
    // straight ahead.
    const away = (index: number) => Math.hypot(way.stands[index].x - pose.x, along(index))
    const reaches = (index: number) => way.stands[index] !== undefined && away(index) < 8.6
    /** How much a screen is in front of the eyes: 1 straight ahead, -1 right behind. */
    const facing = (index: number) =>
      (-Math.sin(pose.yaw) * (way.stands[index].x - pose.x) + Math.cos(pose.yaw) * along(index)) /
      away(index)
    const found =
      picked !== undefined && reaches(picked)
        ? picked
        : stands.filter(reaches).sort((a, b) => facing(b) - facing(a))[0]
    // Away from every screen, the next one along the way says where the walker is.
    const row = found ?? stands.find((index) => along(index) > 0) ?? stands[stands.length - 1] ?? 0
    const exit = gateAhead(pose.x, pose.z, floor.gates) !== undefined
    const words = `${key} ${row} ${found} ${exit}`
    if (told.current !== words) {
      told.current = words
      onPlace(row, found === undefined ? undefined : screens[found].id, exit)
    }
    if (entered !== undefined) onExit()
  }

  const focus = near ?? picked
  const drawn = new Set(picked === undefined ? seen.stands : [...seen.stands, picked])
  const painted = new Set(picked === undefined ? seen.painted : [...seen.painted, picked])
  /** The marks along the way: how much of it is behind. */
  const marks = [25, 50, 75]
    .map((percent) => ({ percent, s: (way.end * percent) / 100 }))
    .filter(({ s }) => way.end > 90 && Math.abs(s - seen.s) < 90)

  return (
    <>
      <ambientLight color="#e4dcff" intensity={1.7} />
      <directionalLight color="#fff0d8" position={[-9, 16, 7]} intensity={1.5} />
      <directionalLight color="#9fd8ff" position={[12, 6, -9]} intensity={0.6} />

      <Sky parts={parts.parts} far={parts.far} />
      <LoadingMap parts={parts.parts} way={way} roam={roam} front={front} />

      {[...drawn].map((index) => {
        const at = way.stands[index]
        const screen = screens[index]
        if (!at || !screen) return null
        return (
          <Billboard
            key={screen.id}
            screen={screen}
            at={at}
            roam={roam}
            parts={parts}
            front={front}
            painted={painted.has(index)}
            awake={index === focus}
            open={index === picked}
            onPick={() => {
              // A screen that is chosen from afar brings the visitor in front of it.
              if (index !== focus) Object.assign(roam.current, spotAtStand(at, mode === 'third'))
              onPick(index)
            }}
          />
        )
      })}

      {seen.s < 60 && (
        <group position={[5.4, 1.9, -9]} rotation={[0, -0.45, 0]} scale={1.4}>
          <Sign
            solid
            title="The Unfinished Road"
            note={screens[0]?.wing ?? 'Loading screens'}
            shadow="#ff7a68"
            position={[0, 0, 0]}
          />
        </group>
      )}

      {marks.map(({ percent, s }) => (
        <group key={percent} position={[0, 6.6, -s]} scale={1.5}>
          <Sign solid title={`${percent}%`} note="loaded" shadow="#4fbfb8" position={[0, 0, 0]} />
        </group>
      ))}

      {way.length - seen.s < 90 && (
        <group position={[-5.6, 1.7, -(way.length - 9)]} rotation={[0, 0.5, 0]} scale={1.5}>
          <Sign solid title="100%" note="The last piece" shadow="#ffcf4d" position={[0, 0, 0]} />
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
