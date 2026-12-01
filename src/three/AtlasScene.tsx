import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  MathUtils,
  ShaderMaterial,
  Vector3,
  type AmbientLight,
  type DirectionalLight,
  type Fog,
  type Group,
  type PointsMaterial,
} from 'three'
import type { HallProps } from '../components/WingWalk'
import { playNote, playRustle } from '../lib/ambience'
import { airOf, BACK, colorsOf, GROUND, HALF, layOut, spotAtSite, type Land } from '../lib/atlas'
import { useWorldMap, regionColors } from '../lib/map'
import { gateAhead, type Floor, type Gate } from '../lib/roam'
import type { Room } from '../lib/rooms'
import { AreaSite, Flyers, Ground, Heavens, Part, Trail, useAtlasParts, type Ink } from './AtlasMap'
import Portal from './Portal'
import Roamer from './Roamer'
import Sign from './Sign'

const LOBBY: Room = { name: 'Lobby', description: '', color: '#ffb02e', path: '/' }
const noop = () => {}
const calm = () => Boolean(window.SakugaFX?.calm)

/** The areas that were surveyed, by their ids, until the page is closed. */
const surveyed = new Set<string>()

/** How close a visitor comes to the road before an area to be at it, and to survey it. */
const REACH = 6.6
const SURVEY = 6.2
/** How far along the road around the visitor the pictures are painted. */
const PAINTED = 34
/** Where the gates to the other regions stand across the end of the road. */
const ACROSS = [[0], [-3, 3], [-5, 0, 5]]

/** The sky: a color at the top and one at the horizon. */
function skyMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { top: { value: new Color() }, low: { value: new Color() } },
    vertexShader: `varying vec3 vWay;
      void main() {
        vWay = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }`,
    fragmentShader: `uniform vec3 top;
      uniform vec3 low;
      varying vec3 vWay;
      void main() {
        float up = normalize(vWay).y;
        vec3 color = mix(low, top, smoothstep(0.0, 0.6, up));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

/** The walk of the Map room: along a straight road over the flat land of a region. */
export default function AtlasScene({
  items,
  mode,
  roam,
  hero,
  insets,
  near,
  picked,
  onPlace,
  onPick,
  onWing,
  onExit,
}: HallProps<Land>) {
  // The list is a new one at every render, and what stands in a region does not change.
  const region = items[0].region
  const key = `${region.id} ${items.length}`
  const lands = useMemo(() => items, [key])
  const road = useMemo(() => layOut(lands), [lands])
  const { sites, end } = road
  const parts = useAtlasParts()
  const air = airOf(region.id)
  const theme = colorsOf(lands[0])
  const map = useWorldMap()
  const others =
    map.status === 'ready'
      ? map.data.regions.filter((item) => item.id !== region.id).slice(0, ACROSS.length)
      : []
  const third = mode === 'third'

  const night = useRef(0)
  const fog = useRef<Fog>(null)
  const sun = useRef<DirectionalLight>(null)
  const ambient = useRef<AmbientLight>(null)
  const needle = useRef<Group>(null)
  const flies = useRef<Group>(null)
  const glow = useRef<PointsMaterial>(null)
  const ink = useRef<Ink>(null)
  const [drawn, setDrawn] = useState<number[]>([])
  const [, setCount] = useState(surveyed.size)
  /** The gate that the walker is close before: 0 is the way to the lobby. */
  const [ahead, setAhead] = useState<number>()
  const told = useRef('')
  const flags = lands.map((land) => surveyed.has(land.id))
  const done = flags.filter(Boolean).length

  const sky = useMemo(skyMaterial, [])
  useEffect(() => () => sky.dispose(), [sky])
  const shades = useMemo(
    () => ({ day: new Color(), dark: new Color('#9aaeff'), other: new Color() }),
    [],
  )

  const swarm = useMemo(() => {
    const geometry = new BufferGeometry()
    const points = Array.from({ length: 70 }, (_, index) => {
      const angle = index * 2.4
      const away = 2.5 + (index % 17) * 0.75
      return [Math.cos(angle) * away, 0.4 + (index % 7) * 0.34, Math.sin(angle) * away]
    })
    geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3))
    return geometry
  }, [])
  useEffect(() => () => swarm.dispose(), [swarm])

  // The first gate leads back to the lobby, and the others to the other regions.
  const gates: Gate[] = [
    { position: [0, 0, BACK], turn: Math.PI, open: true },
    ...others.map((_, index): Gate => ({
      position: [ACROSS[others.length - 1][index], 0, end],
      turn: 0,
      open: true,
    })),
  ]

  const floor = useMemo<Floor>(
    () => ({
      gates: [],
      circles: sites.flatMap((site) => [
        { x: site.x, z: site.z, radius: GROUND },
        { x: site.easel.x, z: site.easel.z, radius: 1.15 },
      ]),
      far: end - 2,
      side: HALF,
    }),
    [road],
  )

  const work = useMemo(() => new Vector3(), [])

  useFrame(({ clock, camera }) => {
    const time = calm() ? 0 : clock.elapsedTime
    const pose = roam.current

    // Day where the visitor arrives, and evening toward the far end of the road.
    const day = 1 - MathUtils.smoothstep(pose.z / end, 0.45, 1.05)
    night.current = 1 - day
    const mix = (to: Color, dayColor: string, nightColor: string) =>
      to.set(nightColor).lerp(shades.other.set(dayColor), day)
    mix(sky.uniforms.top.value, air.day[0], air.night[0])
    mix(sky.uniforms.low.value, air.day[1], air.night[1])
    fog.current?.color.copy(sky.uniforms.low.value)
    if (sun.current) {
      sun.current.color.lerpColors(shades.dark, shades.day.set(air.sun), day)
      sun.current.intensity = 0.9 + day * 0.9
    }
    if (ambient.current) {
      ambient.current.color.lerpColors(shades.dark, shades.day.set(air.sun), day)
      ambient.current.intensity = 1.25 + day * 0.35
    }
    if (glow.current) glow.current.opacity = night.current * 0.95
    if (flies.current) {
      flies.current.position.set(pose.x, Math.sin(time * 1.4) * 0.15, pose.z)
      flies.current.rotation.y = time * 0.07
    }

    // The needle on the ground shows the way to the next area without a flag.
    const pointer = needle.current
    if (!pointer) return
    const next = sites.find((_, index) => !surveyed.has(lands[index].id))
    const far = next ? Math.hypot(next.door.x - pose.x, next.door.z - pose.z) : 0
    pointer.visible = far > REACH
    if (!next || !pointer.visible) return
    const [x, z] = [(next.door.x - pose.x) / far, (next.door.z - pose.z) / far]
    // In front of the eyes without a body, and at the feet with one.
    if (third) pointer.position.set(pose.x + x * 1.35, 0, pose.z + z * 1.35)
    else {
      camera.getWorldDirection(work).setY(0).normalize().multiplyScalar(3.1)
      pointer.position.set(camera.position.x + work.x, 0, camera.position.z + work.z)
    }
    pointer.position.y = 0.16 + Math.sin(time * 3) * 0.03
    pointer.rotation.y = Math.atan2(-x, -z)
  })

  const onFrame: Parameters<typeof Roamer>[0]['onFrame'] = (pose, entered) => {
    if (entered === 0) return onExit()
    if (entered !== undefined) {
      const other = others[entered - 1]
      if (other) onWing(other.name)
      return
    }
    ink.current?.drop(pose.x, pose.z)

    const seen = sites.flatMap((site, index) =>
      Math.abs(site.z - pose.z) < PAINTED || index === picked ? index : [],
    )
    if (seen.join() !== drawn.join()) setDrawn(seen)

    const away = sites.map((site) => Math.hypot(site.door.x - pose.x, site.door.z - pose.z))
    /** How much an area is in front of the eyes: 1 straight ahead, -1 right behind. */
    const facing = (index: number) => {
      const x = sites[index].x - pose.x
      const z = sites[index].z - pose.z
      return (-Math.sin(pose.yaw) * x - Math.cos(pose.yaw) * z) / (Math.hypot(x, z) || 1)
    }
    // The area that the walker is at: the open one, or else the one in reach that is most
    // straight ahead.
    const found =
      picked !== undefined && away[picked] < REACH
        ? picked
        : away
            .flatMap((far, index) => (far < REACH ? index : []))
            .sort((a, b) => facing(b) - facing(a))[0]
    const row = found ?? away.indexOf(Math.min(...away))

    // An area is surveyed when the visitor stands before it.
    if (found !== undefined && away[found] < SURVEY) {
      const id = lands[found].id
      if (!surveyed.has(id)) {
        surveyed.add(id)
        setCount(surveyed.size)
        playRustle(0.5)
        air.notes.forEach((note, index) =>
          window.setTimeout(() => playNote(note), 220 + index * 150),
        )
      }
    }

    const gate = gateAhead(pose.x, pose.z, gates)
    if (gate !== ahead) setAhead(gate)
    const out = gate === 0
    const words = `${key} ${row} ${found} ${out}`
    if (told.current !== words) {
      told.current = words
      onPlace(row, found === undefined ? undefined : lands[found].id, out)
    }
  }

  const focus = near ?? picked

  return (
    <>
      <mesh material={sky} renderOrder={-10} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[10, 32, 20]} />
      </mesh>
      <fog ref={fog} attach="fog" args={[air.day[1], 35, 105]} />
      <ambientLight ref={ambient} intensity={1.5} />
      <directionalLight ref={sun} position={[6, 16, 8]} intensity={1.6} />

      <Ground parts={parts} region={region.id} road={road} flags={flags} />
      <Trail key={key} ink={ink} color={theme.deep} />

      {lands.map((land, index) => (
        <AreaSite
          key={land.id}
          parts={parts}
          land={land}
          site={sites[index]}
          index={index}
          awake={index === focus}
          drawn={drawn.includes(index)}
          surveyed={flags[index]}
          onPick={() => {
            // A landmark that is chosen from afar brings the visitor before it.
            if (index !== focus) Object.assign(roam.current, spotAtSite(index, third))
            onPick(index)
          }}
        />
      ))}

      {/* The board of the region, beside the place of arrival. */}
      <group position={[4.4, 0, -4.5]} rotation={[0, -0.45, 0]} scale={1.35}>
        <Sign
          solid
          title={region.name}
          note={
            done === lands.length
              ? 'Every area surveyed ★'
              : `Surveyed ${done} of ${lands.length} · go forward`
          }
          shadow={theme.accent}
          position={[0, 1.5, 0]}
        />
      </group>

      {gates.map((gate, index) => {
        const other = others[index - 1]
        const room: Room = other
          ? { name: other.name, description: '', color: regionColors(other.id).accent, path: '/map' }
          : LOBBY
        return (
          <Portal
            key={room.name}
            room={room}
            position={gate.position}
            turn={gate.turn}
            scale={1}
            active={ahead === index}
            onHover={noop}
            onClick={(event) => {
              event.stopPropagation()
              // A drag that looks around also ends in a click.
              if (event.delta > 6) return
              if (other) onWing(other.name)
              else onExit()
            }}
          />
        )
      })}

      <Flyers parts={parts} region={region.id} end={end} night={night} />
      <Heavens parts={parts} night={night} />

      <group ref={needle} scale={0.75} visible={false}>
        <Part mesh={parts.get('or_needle_glow')} />
      </group>
      {/* Fireflies that wake in the evening. */}
      <group ref={flies}>
        <points geometry={swarm} raycast={() => null}>
          <pointsMaterial
            ref={glow}
            color="#e8ff9a"
            size={0.09}
            transparent
            opacity={0}
            depthWrite={false}
            blending={AdditiveBlending}
          />
        </points>
      </group>

      <Roamer
        roam={roam}
        third={third}
        hero={hero}
        floor={{ ...floor, gates }}
        insets={insets}
        onFrame={onFrame}
      />
    </>
  )
}
