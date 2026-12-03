import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useShared } from './shared'
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Group,
  type InstancedMesh,
  type PointsMaterial,
} from 'three'
import orreryUrl from '../assets/map/orrery.glb?url'
import {
  airOf,
  BACK,
  colorsOf,
  GROUND,
  HALF,
  LAYOUT,
  MODELS,
  kitOf,
  ROAD,
  type Land,
  type Road,
  type Site,
} from '../lib/atlas'
import { assetUrl } from '../lib/characters'
import { regionColors } from '../lib/map'
import { CARD, drawCard } from './atlasFace'
import { INK } from './lettering'
import Sign from './Sign'

export type Parts = Map<string, Mesh>

const PIVOTS = LAYOUT.pivots as unknown as Record<string, [number, number, number]>
const noRaycast = () => null
const calm = () => Boolean(window.SakugaFX?.calm)
const UP = new Vector3(0, 1, 0)

/** The same numbers at every visit, from 0 to 1. */
function dice(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The meshes of the file, each with the material that the end of its name asks for. */
export function useAtlasParts(): Parts {
  // Draco is off (models use Meshopt), so no decoder is fetched from a CDN.
  const { nodes, scene } = useGLTF(orreryUrl, false, true)
  useShared(orreryUrl, scene)

  const materials = useMemo(() => {
    const painted = { vertexColors: true, side: DoubleSide }
    return {
      lit: new MeshLambertMaterial({ ...painted, flatShading: true }),
      // What shines is not dimmed by the haze, so the sun stays bright far away.
      glow: new MeshBasicMaterial({ ...painted, fog: false }),
      beam: new MeshBasicMaterial({
        ...painted,
        fog: false,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    }
  }, [])
  useEffect(() => () => Object.values(materials).forEach((item) => item.dispose()), [materials])

  return useMemo(() => {
    const found = Object.values(nodes)
      .filter((node): node is Mesh => node instanceof Mesh)
      .map((node) => {
        const mesh = node.clone()
        const end = node.name.slice(node.name.lastIndexOf('_') + 1)
        mesh.material =
          end === 'glow' ? materials.glow : end === 'beam' ? materials.beam : materials.lit
        mesh.updateMatrix()
        return mesh
      })
    return new Map(found.map((mesh) => [mesh.name, mesh]))
  }, [nodes, materials])
}

/** One mesh of the file, with the place that the file gives it. */
export function Part({ mesh, solid = false }: { mesh?: Mesh; solid?: boolean }) {
  if (!mesh) return null
  return (
    <mesh
      geometry={mesh.geometry}
      material={mesh.material}
      position={mesh.position}
      quaternion={mesh.quaternion}
      scale={mesh.scale}
      // Only what is solid stops a click from reaching what is behind it.
      {...(solid ? {} : { raycast: noRaycast })}
    />
  )
}

const both = (parts: Parts, name: string) => (
  <>
    <Part mesh={parts.get(`${name}_paint`)} />
    <Part mesh={parts.get(`${name}_glow`)} />
  </>
)

/** Turns a thing about its upright line, so it faces the eyes. */
function Billboard({
  position,
  scale,
  children,
}: {
  position: [number, number, number]
  scale: number
  children: ReactNode
}) {
  const group = useRef<Group>(null)
  const eye = useMemo(() => new Vector3(), [])
  useFrame(({ camera }) => {
    const thing = group.current
    if (!thing?.parent) return
    thing.parent.worldToLocal(eye.copy(camera.position)).sub(thing.position)
    thing.rotation.y = Math.atan2(eye.x, eye.z)
  })
  return (
    <group ref={group} position={position} scale={scale}>
      {children}
    </group>
  )
}

/** The part of a landmark that moves, and moves more for a visitor. */
function Moving({ parts, kind, level, seed }: { parts: Parts; kind: string; level: RefObject<number>; seed: number }) {
  const group = useRef<Group>(null)
  const angle = useRef(seed)
  const model = MODELS[kind]
  const [x, y, z] = model.pivot

  useFrame(({ clock }, delta) => {
    const thing = group.current
    if (!thing) return
    const step = Math.min(delta, 0.05)
    const woken = level.current
    const still = calm()
    const time = still ? 0 : clock.elapsedTime + seed
    const wave = Math.sin(time * 1.3)
    if (!still) angle.current += step * (0.25 + woken * 1.3)
    switch (model.motion) {
      case 'spin':
        thing.rotation.y = angle.current
        break
      case 'wheel':
        thing.rotation.z = angle.current * 1.4
        break
      case 'tumble':
        thing.rotation.set(angle.current * 0.6, angle.current, 0)
        break
      case 'flag':
        thing.rotation.y = Math.sin(time * 3) * (0.12 + woken * 0.2)
        break
      case 'rock':
        thing.rotation.z = wave * (0.04 + woken * 0.09)
        break
      case 'sway':
        thing.rotation.z = Math.sin(time * 1.6) * (0.07 + woken * 0.3)
        break
      case 'bob':
        thing.position.y = y + wave * 0.14 + woken * 0.45
        thing.rotation.y = Math.sin(time * 0.4) * 0.25
        break
      case 'rise':
        // It stays in its hole until somebody comes.
        thing.position.y = y - 1.1 + woken * 1.7 + wave * 0.1 * woken
        thing.rotation.y = Math.sin(time * 0.8) * 0.5 * woken
        break
      case 'pulse':
        thing.scale.setScalar(1 + Math.sin(time * 2.6) * 0.08 + woken * 0.3)
        break
    }
  })

  return (
    <group ref={group} position={[x, y, z]}>
      <Part mesh={parts.get(`or_site_${kind}_move`)} />
    </group>
  )
}

/** The picture of an area on its easel. */
function Picture({ land }: { land: Land }) {
  const [texture, setTexture] = useState<CanvasTexture>()
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = CARD.width
    canvas.height = CARD.height
    const g = canvas.getContext('2d')!
    drawCard(g, land)
    const face = new CanvasTexture(canvas)
    face.colorSpace = SRGBColorSpace
    face.anisotropy = 8
    setTexture(face)

    const image = new Image()
    image.onload = () => {
      drawCard(g, land, image)
      face.needsUpdate = true
    }
    if (land.area.picture) image.src = assetUrl(land.area.picture)
    return () => {
      image.onload = null
      face.dispose()
    }
  }, [land.id])

  if (!texture) return null
  return (
    <mesh position={[0, 1.84, 0.06]}>
      <planeGeometry args={[2.55, 1.7]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  )
}

/** The flag of a surveyed area, which rises out of the ground. */
function Flag({ parts }: { parts: Parts }) {
  const whole = useRef<Group>(null)
  const cloth = useRef<Group>(null)
  const [x, y, z] = PIVOTS.or_flag_move
  useFrame(({ clock }, delta) => {
    if (!whole.current || !cloth.current) return
    const still = calm()
    const next = still ? 1 : MathUtils.damp(whole.current.scale.y, 1, 4, Math.min(delta, 0.05))
    whole.current.scale.setScalar(next)
    cloth.current.rotation.y = still ? 0 : Math.sin(clock.elapsedTime * 3.2) * 0.35
  })
  return (
    <group ref={whole} scale={0.02}>
      <Part mesh={parts.get('or_flag_paint')} />
      <group ref={cloth} position={[x, y, z]}>
        <Part mesh={parts.get('or_flag_move')} />
      </group>
    </group>
  )
}

type SiteProps = {
  parts: Parts
  land: Land
  site: Site
  awake: boolean
  drawn: boolean
  surveyed: boolean
  index: number
  onPick: () => void
}

/** One area beside the road: its landmark, its name, its picture and its flag. */
export function AreaSite({ parts, land, site, awake, drawn, surveyed, index, onPick }: SiteProps) {
  const model = MODELS[site.kind]
  const body = useRef<Group>(null)
  const level = useRef(0)
  const theme = colorsOf(land)
  const { reports } = land.area

  useFrame((_, delta) => {
    level.current = calm()
      ? Number(awake)
      : MathUtils.damp(level.current, Number(awake), 3, Math.min(delta, 0.05))
    // A small hop of joy when somebody arrives.
    body.current?.scale.setScalar(1 + Math.sin(level.current * Math.PI) * 0.07 + level.current * 0.02)
  })

  const pick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    // A drag that looks around also ends in a click.
    if (event.delta <= 6) onPick()
  }

  return (
    <>
      <group position={[site.x, 0, site.z]} rotation={[0, site.turn, 0]}>
        <group ref={body} onClick={pick}>
          <Part mesh={parts.get(`or_site_${site.kind}_paint`)} solid />
          <Part mesh={parts.get(`or_site_${site.kind}_glow`)} />
          <Moving parts={parts} kind={site.kind} level={level} seed={index * 1.7} />
        </group>
        <Billboard position={[0, Math.max(model.high + 1, 5.2), 0]} scale={2}>
          <Sign
            solid
            title={`${land.no} · ${land.name}`}
            note={surveyed ? 'Surveyed ✓' : `${reports.length} ${reports.length === 1 ? 'report' : 'reports'}`}
            shadow={surveyed ? '#ffd45a' : theme.accent}
            position={[0, 0, 0]}
          />
        </Billboard>
      </group>

      <group
        position={[site.easel.x, 0, site.easel.z]}
        rotation={[0, site.easel.turn, 0]}
        onClick={pick}
      >
        <Part mesh={parts.get('or_easel_paint')} />
        {drawn && <Picture land={land} />}
      </group>

      {surveyed && (
        <group position={[site.flag.x, 0, site.flag.z]} rotation={[0, site.flag.turn, 0]}>
          <Flag parts={parts} />
        </group>
      )}
    </>
  )
}

type Spread = { matrix: Matrix4 }

/** Many copies of one shape. */
function Many({ geometry, material, spread }: { geometry: BufferGeometry; material: Mesh['material']; spread: Spread[] }) {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const copies = mesh.current
    if (!copies) return
    spread.forEach(({ matrix }, index) => copies.setMatrixAt(index, matrix))
    copies.instanceMatrix.needsUpdate = true
  }, [spread])
  return (
    <instancedMesh
      key={spread.length}
      ref={mesh}
      args={[geometry, undefined, spread.length]}
      material={material}
      frustumCulled={false}
      raycast={noRaycast}
    />
  )
}

/** Lays a flat thing on the ground. */
const onGround = (x: number, y: number, z: number, size: number) =>
  new Matrix4().makeScale(size, size, size).setPosition(x, y, z)

/** How far the ground reaches past both sides of the road, and past both of its ends. */
const WIDE = 120
const PAST = 120
/** The size of one patch of ground, in meters. */
const PATCH = 4

/** The low-poly ground, painted in patches of two shades. */
function Fields({ region, end }: { region: number; end: number }) {
  const geometry = useMemo(() => {
    const roll = dice(region * 31 + 7)
    const depth = PAST * 2 - end
    const plane = new PlaneGeometry(
      WIDE * 2,
      depth,
      Math.ceil((WIDE * 2) / PATCH),
      Math.ceil(depth / PATCH),
    )
    const flat = plane.rotateX(-Math.PI / 2).translate(0, 0, end / 2).toNonIndexed()
    plane.dispose()
    const [low, high] = airOf(region).ground.map((color) => new Color(color))
    const shade = new Color()
    const colors: number[] = []
    const points = flat.getAttribute('position')
    for (let face = 0; face < points.count / 3; face++) {
      const x = points.getX(face * 3)
      const z = points.getZ(face * 3)
      // Wide waves make fields, and chance breaks them up.
      const wave = Math.sin(x * 0.11 + Math.sin(z * 0.05) * 2) * Math.sin(z * 0.09 + x * 0.03)
      shade.lerpColors(low, high, MathUtils.clamp(0.5 + wave * 0.7 + (roll() - 0.5) * 0.35, 0, 1))
      for (let corner = 0; corner < 3; corner++) colors.push(shade.r, shade.g, shade.b)
    }
    flat.setAttribute('color', new Float32BufferAttribute(colors, 3))
    return flat
  }, [region, end])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh geometry={geometry} position={[0, -0.02, 0]} raycast={noRaycast}>
      <meshLambertMaterial vertexColors />
    </mesh>
  )
}

/** A flat rectangle on the ground. */
function Slab({
  x,
  y,
  z,
  wide,
  long,
  color,
}: {
  x: number
  y: number
  z: number
  wide: number
  long: number
  color: string
}) {
  return (
    <mesh position={[x, y, z]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
      <planeGeometry args={[wide, long]} />
      <meshLambertMaterial color={color} />
    </mesh>
  )
}

/** Two bars that meet in a tip toward -z. */
const CHEVRON = [-1, 1].flatMap((side) => {
  const [tip, back, outer, thick] = [-0.45, 0.2, 0.7, 0.28]
  const a = [0, 0, tip]
  const b = [side * outer, 0, back]
  const c = [side * outer, 0, back + thick]
  const d = [0, 0, tip + thick]
  return [a, b, c, a, c, d].flat()
})

/** The arrows on the road, which all point forward. */
function Arrows({ end, color }: { end: number; color: string }) {
  const mesh = useRef<InstancedMesh>(null)
  const chevron = useMemo(
    () => new BufferGeometry().setAttribute('position', new Float32BufferAttribute(CHEVRON, 3)),
    [],
  )
  useEffect(() => () => chevron.dispose(), [chevron])
  const count = Math.floor((-end - 2) / 4)

  useLayoutEffect(() => {
    const copies = mesh.current
    if (!copies) return
    for (let index = 0; index < count; index++) {
      copies.setMatrixAt(index, onGround(0, 0.03, -2.5 - index * 4, 1))
    }
    copies.instanceMatrix.needsUpdate = true
  }, [count])

  return (
    <instancedMesh
      key={count}
      ref={mesh}
      args={[chevron, undefined, count]}
      frustumCulled={false}
      raycast={noRaycast}
    >
      <meshBasicMaterial color={color} side={DoubleSide} transparent opacity={0.7} depthWrite={false} />
    </instancedMesh>
  )
}

/** The number of an area, painted on the road before it. It reads upright on the way forward. */
function RoadNumber({ site, no, done, color }: { site: Site; no: number; done: boolean; color: string }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const g = canvas.getContext('2d')!
    g.beginPath()
    g.arc(128, 128, 112, 0, Math.PI * 2)
    g.fillStyle = done ? '#ffd45a' : '#ffffff'
    g.fill()
    g.lineWidth = 22
    g.strokeStyle = done ? INK : color
    g.stroke()
    g.fillStyle = INK
    g.font = "italic 800 128px 'Avenir Next', Nunito, 'Segoe UI', system-ui, sans-serif"
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(no), 122, 136)
    const face = new CanvasTexture(canvas)
    face.colorSpace = SRGBColorSpace
    face.anisotropy = 8
    return face
  }, [no, done, color])
  useEffect(() => () => texture.dispose(), [texture])

  return (
    <mesh
      position={[site.side * 1.1, 0.05, site.door.z]}
      rotation={[-Math.PI / 2, 0, 0]}
      raycast={noRaycast}
    >
      {/* Long along the road, as painted marks are, so it reads from low and far. */}
      <planeGeometry args={[1.3, 2.3]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}

/** The small things that grow and lie all over the land, away from the road and the areas. */
function Bits({ parts, region, road }: { parts: Parts; region: number; road: Road }) {
  const kinds = useMemo(() => {
    const roll = dice(region * 97 + 5)
    const { sites, end } = road
    const taken = [
      ...sites.map((site) => ({ x: site.x, z: site.z, away: GROUND + 0.5 })),
      ...sites.map((site) => ({ ...site.easel, away: 1.9 })),
      ...sites.map((site) => ({ ...site.flag, away: 0.9 })),
      { x: 0, z: BACK, away: 2.2 },
      ...[-5, -3, 0, 3, 5].map((x) => ({ x, z: end, away: 2.2 })),
    ]
    const [wide, near] = [HALF + 22, 24]
    const depth = near * 2 - end
    return [0, 1, 2].map((kind) => {
      const mesh = parts.get(`or_bit_${kitOf(region)}_${kind}_paint`)
      const spread: Spread[] = []
      const wanted = Math.round(wide * 2 * depth * [0.09, 0.04, 0.035][kind])
      for (let tries = 0; tries < wanted * 3 && spread.length < wanted && mesh; tries++) {
        const x = (roll() * 2 - 1) * wide
        const z = near - roll() * depth
        const size = 0.6 + roll() * 0.8
        const spin = new Quaternion().setFromAxisAngle(UP, roll() * Math.PI * 2)
        // The road, its side paths and the cross road at its end stay free.
        if (Math.abs(x) < ROAD + 0.7 && z < BACK + 2 && z > end - 2) continue
        if (Math.abs(x) < 7.2 && Math.abs(z - end - 0.6) < 2.5) continue
        if (sites.some((site) => x * site.side > 0 && Math.abs(x) < 6 && Math.abs(z - site.z) < 1.2)) continue
        if (taken.some((place) => Math.hypot(x - place.x, z - place.z) < place.away)) continue
        const matrix = new Matrix4()
          .compose(new Vector3(x, -0.03, z), spin, new Vector3(size, size, size))
          .multiply(mesh.matrix)
        spread.push({ matrix })
      }
      return { mesh, spread }
    })
  }, [parts, region, road])

  return (
    <>
      {kinds.map(
        ({ mesh, spread }, index) =>
          mesh && (
            <Many
              key={`${region}-${index}`}
              geometry={mesh.geometry}
              material={mesh.material}
              spread={spread}
            />
          ),
      )}
    </>
  )
}

/** How many drops of ink a walk leaves behind. */
const DROPS = 260

/** The line that the walker draws onto the map, in ink that is laid drop after drop. */
export type Ink = { drop: (x: number, z: number) => void }

export function Trail({ ink, color }: { ink: RefObject<Ink | null>; color: string }) {
  const mesh = useRef<InstancedMesh>(null)
  const dot = useMemo(() => new CircleGeometry(0.11, 7).rotateX(-Math.PI / 2), [])
  useEffect(() => () => dot.dispose(), [dot])

  useLayoutEffect(() => {
    const copies = mesh.current
    if (!copies) return
    // A drop that has not fallen has no size.
    const none = new Matrix4().makeScale(0, 0, 0)
    for (let index = 0; index < DROPS; index++) copies.setMatrixAt(index, none)
    copies.instanceMatrix.needsUpdate = true
    let next = 0
    let last: [number, number] | undefined
    ink.current = {
      drop: (x, z) => {
        if (last && Math.hypot(x - last[0], z - last[1]) < 0.7) return
        last = [x, z]
        copies.setMatrixAt(next, onGround(x, 0.07, z, 1))
        copies.instanceMatrix.needsUpdate = true
        next = (next + 1) % DROPS
      },
    }
  }, [])

  return (
    <instancedMesh ref={mesh} args={[dot, undefined, DROPS]} frustumCulled={false} raycast={noRaycast}>
      <meshBasicMaterial color={color} />
    </instancedMesh>
  )
}

/** The ground of one region, its road and everything that lies on it. */
export function Ground({
  parts,
  region,
  road,
  flags,
}: {
  parts: Parts
  region: number
  road: Road
  flags: boolean[]
}) {
  const { sites, end } = road
  const theme = regionColors(region)
  const paving = airOf(region).road
  // From behind the gate to the lobby to the gates at the far end.
  const middle = (BACK + end) / 2
  const long = BACK - end
  return (
    <>
      <Fields region={region} end={end} />
      <Slab x={0} y={0.01} z={middle} wide={ROAD * 2} long={long} color={paving} />
      {[-1, 1].map((side) => (
        <Slab key={side} x={side * ROAD} y={0.02} z={middle} wide={0.18} long={long} color={theme.accent} />
      ))}
      {/* The cross road before the gates to the other regions. */}
      <Slab x={0} y={0.015} z={end + 0.6} wide={13} long={3} color={paving} />
      <Arrows end={end} color={theme.deep} />
      {sites.map((site, index) => (
        <group key={index}>
          {/* A side path from the road to the landmark. */}
          <Slab
            x={site.side * (ROAD + 2)}
            y={0.025}
            z={site.z}
            wide={4}
            long={1.1}
            color={flags[index] ? '#ffc42e' : paving}
          />
          <RoadNumber site={site} no={index + 1} done={flags[index]} color={theme.accent} />
        </group>
      ))}
      <Bits parts={parts} region={region} road={road} />
    </>
  )
}

/** The stars and the sun, which stay as far away wherever the visitor walks. */
export function Heavens({ parts, night }: { parts: Parts; night: RefObject<number> }) {
  const whole = useRef<Group>(null)
  const rays = useRef<Group>(null)
  const stars = useRef<PointsMaterial>(null)
  const field = useMemo(() => {
    const roll = dice(11)
    const points = Array.from({ length: 900 }, () => {
      const y = 0.06 + roll() * 0.94
      const angle = roll() * Math.PI * 2
      const ring = Math.sqrt(1 - y * y)
      const far = 120 + roll() * 60
      return [ring * Math.cos(angle) * far, y * far, ring * Math.sin(angle) * far]
    })
    return new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(points.flat(), 3),
    )
  }, [])
  useEffect(() => () => field.dispose(), [field])

  useFrame(({ clock, camera }) => {
    whole.current?.position.set(camera.position.x, 0, camera.position.z)
    if (stars.current) stars.current.opacity = night.current * 0.9
    if (rays.current && !calm()) rays.current.rotation.z = clock.elapsedTime * 0.15
  })

  return (
    <group ref={whole}>
      <points geometry={field} raycast={noRaycast}>
        <pointsMaterial ref={stars} color="#ffffff" size={0.9} transparent depthWrite={false} fog={false} />
      </points>
      {/* The sun always hangs ahead, over the far end of the road. */}
      <group position={[0, 17, -90]} scale={3.4}>
        <Part mesh={parts.get('or_sun_glow')} />
        <group ref={rays}>
          <Part mesh={parts.get('or_sun_move')} />
        </group>
      </group>
    </group>
  )
}

/** Copies of one model that drift over the land, from one side to the other. */
function Flock({
  parts,
  name,
  end,
  count,
  seed,
  high,
  size,
  speed,
  spin = 0,
}: {
  parts: Parts
  name: string
  end: number
  count: number
  seed: number
  /** The lowest and the highest height above the ground. */
  high: [number, number]
  size: number
  /** Meters in a second. */
  speed: number
  spin?: number
}) {
  const group = useRef<Group>(null)
  const paths = useMemo(() => {
    const roll = dice(seed)
    return Array.from({ length: count }, (_, index) => ({
      x: roll() * 90,
      // One in every stretch of the road, so they are not all in one place.
      z: 10 + ((end - 30) * (index + roll())) / count,
      share: roll(),
      phase: roll() * 7,
      pace: 0.6 + roll() * 0.8,
    }))
  }, [count, seed, end])

  useFrame(({ clock }) => {
    const time = calm() ? 0 : clock.elapsedTime
    group.current?.children.forEach((child, index) => {
      const { x, z, share, phase, pace } = paths[index]
      child.position.set(
        ((x + time * speed * pace) % 90) - 45,
        MathUtils.lerp(high[0], high[1], share) + Math.sin(time * pace + phase) * 0.35,
        z,
      )
      child.rotation.y = phase + time * spin
    })
  })

  return (
    <group ref={group}>
      {paths.map((path, index) => (
        <group key={index} scale={size * (0.75 + path.share * 0.5)}>
          {both(parts, name)}
        </group>
      ))}
    </group>
  )
}

/** How many links the body of the dragon has. */
const LINKS = 24

/** The dragon of Huanglong, which circles high over the whole road. */
function Dragon({ parts, end }: { parts: Parts; end: number }) {
  const group = useRef<Group>(null)

  useFrame(({ clock }) => {
    const [middle, long, wide] = [end / 2, -end / 2 + 14, 18]
    // The links keep about the same distance, whatever the size of the loop is.
    const round = Math.sqrt((long * long + wide * wide) / 2)
    const lead = (calm() ? 0 : (clock.elapsedTime * 7) / round) - Math.PI / 2
    group.current?.children.forEach((link, index) => {
      const t = lead - (index * 1.1) / round
      link.position.set(Math.cos(t) * wide, 13 + Math.sin(t * 9) * 1.1, middle + Math.sin(t) * long)
      link.rotation.y = Math.atan2(-Math.sin(t) * wide, Math.cos(t) * long)
    })
  })

  return (
    <group ref={group}>
      {Array.from({ length: LINKS }, (_, index) => {
        const tail = index === LINKS - 1
        const size = index ? 1.35 * (1 - (index / LINKS) * 0.55) : 1.55
        return (
          <group key={index} scale={size}>
            {both(parts, index === 0 ? 'or_dragon_head' : tail ? 'or_dragon_tail' : 'or_dragon_body')}
          </group>
        )
      })}
    </group>
  )
}

/** What flies over a region; every region has something of its own. */
export function Flyers({
  parts,
  region,
  end,
  night,
}: {
  parts: Parts
  region: number
  end: number
  night: RefObject<number>
}) {
  useFrame(() => {
    // The northern lights are faint by day, and bright in the night.
    const curtain = parts.get('or_aurora_beam')?.material
    if (curtain instanceof MeshBasicMaterial) curtain.opacity = 0.05 + night.current * 0.32
  })
  const kind = kitOf(region)
  return (
    <>
      <Flock parts={parts} name="or_cloud" end={end} count={kind === 900 ? 5 : 11} seed={region + 3}
        high={[11, 17]} size={1.4} speed={0.5} />
      {kind === 1 && <Dragon parts={parts} end={end} />}
      {kind === 900 && (
        <Flock parts={parts} name="or_drone" end={end} count={12} seed={41}
          high={[6, 10]} size={0.9} speed={1.6} spin={1.6} />
      )}
      {kind === 3 && (
        <Flock parts={parts} name="or_balloon" end={end} count={11} seed={23}
          high={[9, 15]} size={1.15} speed={0.7} />
      )}
      {kind === 4 && (
        <>
          <group position={[0, 16, end / 2]} rotation={[0.12, 0, 0.08]} scale={70}>
            <Part mesh={parts.get('or_aurora_beam')} />
          </group>
          <group position={[0, 22, end / 2]} rotation={[-0.1, 1.2, 0]} scale={90}>
            <Part mesh={parts.get('or_aurora_beam')} />
          </group>
        </>
      )}
    </>
  )
}

useGLTF.preload(orreryUrl, false, true)
