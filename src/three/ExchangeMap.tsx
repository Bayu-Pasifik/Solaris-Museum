import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useShared } from './shared'
import {
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  QuadraticBezierCurve3,
  ShaderMaterial,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  type Group,
  type InstancedMesh,
} from 'three'
import exchangeUrl from '../assets/messages/exchange.glb?url'
import { heightAt, LAYOUT, type Roof, type Stand, type Way } from '../lib/exchange'
import type { Roam } from '../lib/roam'

export type Parts = Map<string, Mesh>

const PIVOTS = LAYOUT.pivots as unknown as Record<string, [number, number, number]>
const { street, plaza, bridge, tile: TILE, sky: SKY } = LAYOUT
const noRaycast = () => null
export const calm = () => Boolean(window.SakugaFX?.calm)
const mod = (value: number, size: number) => ((value % size) + size) % size
/** A number between 0 and 1 that is the same every time for "seed". */
const hash = (seed: number) => mod(Math.sin(seed * 91.7 + 13.1) * 43758.5453, 1)

/** The meshes of the file, each with the material that the end of its name asks for. */
export function useExchangeParts() {
  // Draco is off (models use Meshopt), so no decoder is fetched from a CDN.
  const { nodes, scene } = useGLTF(exchangeUrl, false, true)
  useShared(exchangeUrl, scene)

  const kit = useMemo(() => {
    const painted = { vertexColors: true, side: DoubleSide }
    return {
      lit: new MeshLambertMaterial({ ...painted, flatShading: true }),
      glow: new MeshBasicMaterial(painted),
      // The moon stands far behind the air.
      far: new MeshBasicMaterial({ ...painted, fog: false }),
      tints: new Map<string, MeshBasicMaterial>(),
    }
  }, [])
  useEffect(
    () => () => {
      for (const item of [kit.lit, kit.glow, kit.far, ...kit.tints.values()]) item.dispose()
      kit.tints.clear()
    },
    [kit],
  )

  const parts = useMemo<Parts>(() => {
    const found = Object.values(nodes)
      .filter((node): node is Mesh => node instanceof Mesh)
      .map((node) => {
        const mesh = node.clone()
        const { name } = node
        const end = name.slice(name.lastIndexOf('_') + 1)
        mesh.material =
          // So do the windows of the town above, which would else be lost in the haze.
          name === 'ex_moon_glow' || name === 'ex_dot_spark' || name === 'ex_sky_glow'
            ? kit.far
            : end === 'glow' || end === 'tint' || end === 'spark' || name === 'ex_letter_glow'
              ? kit.glow
              : kit.lit
        mesh.updateMatrix()
        return mesh
      })
    return new Map(found.map((mesh) => [mesh.name, mesh]))
  }, [nodes, kit])

  /** The material of a "_tint" mesh in one color. */
  const tint = (color: string) => {
    let material = kit.tints.get(color)
    if (!material) {
      material = new MeshBasicMaterial({ color, vertexColors: true, side: DoubleSide })
      kit.tints.set(color, material)
    }
    return material
  }

  return { parts, tint }
}

/** One mesh of the file, with the place that the file gives it. */
export function Part({ mesh, material }: { mesh?: Mesh; material?: Mesh['material'] }) {
  if (!mesh) return null
  return (
    <mesh
      geometry={mesh.geometry}
      material={material ?? mesh.material}
      position={mesh.position}
      quaternion={mesh.quaternion}
      scale={mesh.scale}
      raycast={noRaycast}
    />
  )
}

/** The lit and the shining mesh of one thing. */
export function Thing({ parts, name }: { parts: Parts; name: string }) {
  return (
    <>
      <Part mesh={parts.get(`${name}_paint`)} />
      <Part mesh={parts.get(`${name}_glow`)} />
    </>
  )
}

/** Many copies of the meshes of one thing; "put" places the copy "index". */
export function Copies({
  parts,
  names,
  count,
  put,
  live = false,
}: {
  parts: Parts
  names: string[]
  count: number
  put: (dummy: Object3D, index: number, time: number) => void
  /** True when the copies move. */
  live?: boolean
}) {
  const meshes = useRef<(InstancedMesh | null)[]>([])
  const dummy = useMemo(() => new Object3D(), [])
  const draw = (time: number) => {
    for (let index = 0; index < count; index++) {
      dummy.position.set(0, 0, 0)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(1)
      put(dummy, index, time)
      dummy.updateMatrix()
      for (const mesh of meshes.current) mesh?.setMatrixAt(index, dummy.matrix)
    }
    for (const mesh of meshes.current) if (mesh) mesh.instanceMatrix.needsUpdate = true
  }
  useLayoutEffect(() => draw(0))
  useFrame(({ clock }) => {
    if (live && !calm()) draw(clock.elapsedTime)
  })

  return (
    <>
      {names.map((name, at) => {
        const mesh = parts.get(name)
        if (!mesh) return null
        return (
          <instancedMesh
            key={`${name} ${count}`}
            ref={(item) => {
              meshes.current[at] = item
            }}
            args={[mesh.geometry, mesh.material as MeshBasicMaterial, count]}
            frustumCulled={false}
            raycast={noRaycast}
          />
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------- the way

/** Half a meter of bridge each, from one roof to the next. */
function Bridge({ parts, roofs, from }: { parts: Parts; roofs: Roof[]; from: number }) {
  const count = Math.round(bridge.length / 0.5)
  return (
    <Copies
      parts={parts}
      names={['ex_plank_paint', 'ex_plank_glow']}
      count={count}
      put={(dummy, index) => {
        const s = from + 0.25 + index * 0.5
        const height = heightAt(roofs, s)
        dummy.position.set(0, height, -s)
        dummy.rotation.x = Math.atan2(
          heightAt(roofs, s + 0.25) - heightAt(roofs, s - 0.25),
          0.5,
        )
      }}
    />
  )
}

const POST = new CylinderGeometry(0.09, 0.13, 1, 6)
const BIRDS = [-3.6, -2.4, -0.4, 0.9, 3.1]

/** A line over a bridge, with pigeons that fly up when a visitor comes near. */
function Wire({
  parts,
  at,
  height,
  roam,
}: {
  parts: Parts
  at: number
  height: number
  roam: RefObject<Roam>
}) {
  const birds = useRef<(Group | null)[]>([])
  const wings = useRef<(Group | null)[]>([])
  const scared = useRef(0)
  const top = height + 6.6
  const hang = (x: number) => top - 1.1 * (1 - (x / 9.5) ** 2)
  const line = useMemo(
    () =>
      new TubeGeometry(
        new QuadraticBezierCurve3(
          new Vector3(-9.5, top, 0),
          new Vector3(0, top - 2.2, 0),
          new Vector3(9.5, top, 0),
        ),
        24,
        0.03,
        4,
      ),
    [top],
  )
  useEffect(() => () => line.dispose(), [line])

  useFrame(({ clock }, delta) => {
    if (calm()) return
    const step = Math.min(delta, 0.05)
    const near = Math.abs(-roam.current.z - at) < 8
    scared.current += ((near ? 1 : 0) - scared.current) * (1 - Math.exp(-(near ? 2.2 : 0.8) * step))
    const up = scared.current
    const time = clock.elapsedTime
    BIRDS.forEach((x, index) => {
      const bird = birds.current[index]
      if (!bird) return
      const own = hash(at + index)
      const circle = time * (1.2 + own) + own * 7
      bird.position.set(
        x + up * Math.cos(circle) * 2.6,
        hang(x) + up * (3.2 + own * 2.4 + Math.sin(circle * 1.7) * 0.5),
        up * Math.sin(circle) * 2.6,
      )
      bird.rotation.y = up > 0.05 ? -circle : own * 0.8 - 0.4
      // Folded while they sit, and beating in the air.
      const beat = up > 0.05 ? Math.sin(time * 17 + own * 9) * 0.9 : -1.35
      const left = wings.current[index * 2]
      const right = wings.current[index * 2 + 1]
      if (left) left.rotation.z = -beat
      if (right) right.rotation.z = beat
    })
  })

  return (
    <group position={[0, 0, -at]}>
      <mesh geometry={line} raycast={noRaycast}>
        <meshBasicMaterial color="#171040" />
      </mesh>
      {[-9.5, 9.5].map((x) => (
        <mesh
          key={x}
          geometry={POST}
          position={[x, top / 2 - 4, 0]}
          scale={[1, top + 8, 1]}
          raycast={noRaycast}
        >
          <meshLambertMaterial color="#8a5238" />
        </mesh>
      ))}
      {BIRDS.map((x, index) => (
        <group
          key={x}
          ref={(item) => {
            birds.current[index] = item
          }}
          position={[x, hang(x), 0]}
        >
          <Part mesh={parts.get('ex_bird_paint')} />
          {(['ex_birdleft_move', 'ex_birdright_move'] as const).map((name, side) => (
            <group
              key={name}
              position={[side ? 0.1 : -0.1, 0.21, 0]}
              rotation={[0, 0, side ? -1.35 : 1.35]}
              ref={(item) => {
                wings.current[index * 2 + side] = item
              }}
            >
              <Part mesh={parts.get(name)} />
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}

/** The roofs near the visitor, with their neighbours, their bridges and their wires. */
function Roofs({ parts, way, roam }: { parts: Parts; way: Way; roam: RefObject<Roam> }) {
  const range = () => {
    const s = -roam.current.z
    return way.roofs
      .map((roof, index) => (roof.to > s - 50 && roof.from < s + 115 ? index : -1))
      .filter((index) => index >= 0)
      .join()
  }
  const [shown, setShown] = useState(range)
  useFrame(() => {
    const next = range()
    if (next !== shown) setShown(next)
  })

  return (
    <>
      {shown
        .split(',')
        .filter(Boolean)
        .map(Number)
        .map((index) => {
          const roof = way.roofs[index]
          if (!roof) return null
          const wide = roof.kind !== 'street'
          const half = wide ? plaza.half : street.half
          const length = roof.to - roof.from
          const rows = wide ? [length / 2] : [7, 21.5]
          const next = way.roofs[index + 1]
          return (
            <group key={`${way.groups} ${index}`}>
              <group position={[0, roof.height, -roof.from]}>
                <Thing parts={parts} name={wide ? 'ex_plaza' : 'ex_street'} />
              </group>
              {rows.flatMap((along, row) =>
                [-1, 1].map((side) => {
                  const kind = (index * 2 + row + (side > 0 ? 0 : 3)) % 4
                  return (
                    <group
                      key={`${row} ${side}`}
                      position={[side * (half + 7), roof.height, -(roof.from + along)]}
                      scale={[side, 1, 1]}
                    >
                      <Thing parts={parts} name={`ex_side${kind}`} />
                    </group>
                  )
                }),
              )}
              {next && (
                <>
                  <Bridge parts={parts} roofs={way.roofs} from={roof.to} />
                  <Wire
                    parts={parts}
                    at={(roof.to + next.from) / 2}
                    height={Math.max(roof.height, next.height)}
                    roam={roam}
                  />
                </>
              )}
            </group>
          )
        })}
    </>
  )
}

// ---------------------------------------------------------------- the town and the sky

const DOME = new ShaderMaterial({
  side: BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    low: { value: new Color('#ff7ba6') },
    middle: { value: new Color('#4b2f8f') },
    high: { value: new Color('#100b36') },
  },
  vertexShader: `varying vec3 vWay;
    void main() {
      vWay = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `uniform vec3 low;
    uniform vec3 middle;
    uniform vec3 high;
    varying vec3 vWay;
    void main() {
      vec3 color = mix(low, middle, smoothstep(-0.12, 0.16, vWay.y));
      color = mix(color, high, smoothstep(0.16, 0.7, vWay.y));
      gl_FragColor = vec4(color, 1.0);
      #include <colorspace_fragment>
    }`,
})

function useStars() {
  const stars = useMemo(() => {
    const places: number[] = []
    for (let index = 0; index < 420; index++) {
      const angle = hash(index) * Math.PI * 2
      const up = 0.08 + hash(index + 500) * 0.9
      const flat = Math.sqrt(1 - up * up)
      places.push(Math.cos(angle) * flat * 190, up * 190, Math.sin(angle) * flat * 190)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(places, 3))
    return geometry
  }, [])
  useEffect(() => () => stars.dispose(), [stars])
  return stars
}

/** The sky, the moon that waits for an answer, the air ship and what else flies along. */
function Air({ parts, roam }: { parts: Parts; roam: RefObject<Roam> }) {
  const all = useRef<Group>(null)
  const dots = useRef<(Group | null)[]>([])
  const ship = useRef<Group>(null)
  const screw = useRef<Group>(null)
  const stars = useStars()
  const words = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 160
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return { canvas, texture }
  }, [])
  useEffect(() => () => words.texture.dispose(), [words])
  const written = useRef(-1)

  useFrame(({ clock }) => {
    const time = calm() ? 0 : clock.elapsedTime
    all.current?.position.set(0, 0, roam.current.z)
    dots.current.forEach((dot, index) => {
      const lift = Math.max(Math.sin(time * 3.4 - index * 0.9), 0)
      dot?.position.set((index - 1) * 4.3, lift * 1.2, PIVOTS.ex_dot_spark[2])
    })
    if (ship.current) {
      const turn = time * 0.035
      ship.current.position.set(
        -Math.cos(turn) * 27,
        17 + Math.sin(time * 0.4) * 0.8,
        -52 + Math.sin(turn) * 30,
      )
      ship.current.rotation.y = turn
    }
    if (screw.current) screw.current.rotation.z = time * 9
    // The board of the air ship types.
    const beat = Math.floor(time * 2.4) % 4
    if (written.current !== beat) {
      written.current = beat
      const g = words.canvas.getContext('2d')!
      g.fillStyle = '#120d30'
      g.fillRect(0, 0, 512, 160)
      g.fillStyle = '#8dfff0'
      g.font = "italic 800 82px 'Avenir Next', Nunito, 'Segoe UI', system-ui, sans-serif"
      g.textBaseline = 'middle'
      g.fillText(`typing${'.'.repeat(beat)}`, 70, 84)
      words.texture.needsUpdate = true
    }
  })

  return (
    <group ref={all}>
      <mesh material={DOME} renderOrder={-2} raycast={noRaycast} frustumCulled={false}>
        <sphereGeometry args={[200, 32, 20]} />
      </mesh>
      <points geometry={stars} raycast={noRaycast} frustumCulled={false}>
        <pointsMaterial color="#fff2d8" size={1.5} sizeAttenuation={false} fog={false} />
      </points>
      <group position={[34, 25, -128]} rotation={[0, -0.22, 0]}>
        <Part mesh={parts.get('ex_moon_glow')} />
        {[0, 1, 2].map((index) => (
          <group
            key={index}
            ref={(item) => {
              dots.current[index] = item
            }}
          >
            <Part mesh={parts.get('ex_dot_spark')} />
          </group>
        ))}
      </group>
      <group ref={ship}>
        <Thing parts={parts} name="ex_blimp" />
        <group ref={screw} position={PIVOTS.ex_screw_move}>
          <Part mesh={parts.get('ex_screw_move')} />
        </group>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * 3.18, 0, 0]}
            rotation={[0, (side * Math.PI) / 2, 0]}
            raycast={noRaycast}
          >
            <planeGeometry args={[7.2, 2.25]} />
            <meshBasicMaterial map={words.texture} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

/** Letters folded into planes, letters that float up, and the lights of the cars far below. */
function Traffic({ parts, roam }: { parts: Parts; roam: RefObject<Roam> }) {
  return (
    <>
      <Copies
        parts={parts}
        names={['ex_plane_glow']}
        count={18}
        live
        put={(dummy, index, time) => {
          // Half of them fly with the visitor, half against.
          const way = index % 2 ? 1 : -1
          const speed = 3 + hash(index) * 5
          const s = -roam.current.z - 25 + mod(hash(index + 3) * 90 + time * speed * way + roam.current.z, 90)
          const x = (hash(index + 7) - 0.5) * 22
          const y = 4.4 + hash(index + 11) * 11
          const wave = time * 0.8 + index
          dummy.position.set(x + Math.sin(wave) * 2.2, y + Math.sin(wave * 1.7) * 0.7, -s)
          dummy.rotation.set(
            Math.cos(wave * 1.7) * 0.18,
            (way > 0 ? 0 : Math.PI) - Math.cos(wave) * 0.35 * way,
            Math.cos(wave) * 0.5,
            'YXZ',
          )
          dummy.scale.setScalar(0.5 + hash(index + 13) * 0.5)
        }}
      />
      <Copies
        parts={parts}
        names={['ex_letter_paint', 'ex_letter_glow']}
        count={14}
        live
        put={(dummy, index, time) => {
          const s = -roam.current.z - 14 + mod(hash(index + 21) * 80 + roam.current.z, 80)
          const side = index % 2 ? 1 : -1
          const rise = mod(hash(index + 29) * 30 + time * (0.5 + hash(index) * 0.6), 30)
          dummy.position.set(side * (7.5 + hash(index + 33) * 9), rise - 6, -s)
          dummy.rotation.set(0, time * 0.5 + index, Math.sin(time + index) * 0.2)
          dummy.scale.setScalar(Math.min(rise / 4, (30 - rise) / 4, 1) * 0.9)
        }}
      />
      <Copies
        parts={parts}
        names={['ex_car_glow']}
        count={40}
        live
        put={(dummy, index, time) => {
          const lane = [-19, -7, 7, 19][index % 4]
          const way = index % 4 < 2 ? 1 : -1
          const s = -roam.current.z - 40 + mod(hash(index + 41) * 170 + time * 9 * way + roam.current.z, 170)
          dummy.position.set(lane + way * 0.9, -45.2, -s)
          dummy.rotation.y = way > 0 ? 0 : Math.PI
          dummy.scale.setScalar(1.5)
        }}
      />
    </>
  )
}

/** The tiles of the town below and of the town above around the visitor. */
function Towns({ parts, roam }: { parts: Parts; roam: RefObject<Roam> }) {
  const at = () => Math.floor(-roam.current.z / TILE)
  const [middle, setMiddle] = useState(at)
  useFrame(() => {
    const next = at()
    if (next !== middle) setMiddle(next)
  })

  return (
    <>
      {[middle - 1, middle, middle + 1, middle + 2].map((index) => (
        <group key={index}>
          <group position={[0, 0, -index * TILE]}>
            <Thing parts={parts} name="ex_city" />
          </group>
          {/* The other end of the line hangs upside down. */}
          <group position={[0, SKY, -index * TILE]} rotation={[0, 0, Math.PI]}>
            <Thing parts={parts} name="ex_sky" />
          </group>
        </group>
      ))}
    </>
  )
}

// ---------------------------------------------------------------- the landmarks

/** The two tins of the great telephone, one in each city, and the string between them. */
function Cans({ parts }: { parts: Parts }) {
  const low: [number, number, number] = [-23, -3, -46]
  const high: [number, number, number] = [19, SKY + 3, -84]
  const string = useMemo(() => {
    const from = new Vector3(low[0], low[1] + 11, low[2])
    const to = new Vector3(high[0], high[1] - 11, high[2])
    const sag = from.clone().add(to).multiplyScalar(0.5)
    sag.y -= 7
    const curve = new QuadraticBezierCurve3(from, sag, to)
    return { curve, geometry: new TubeGeometry(curve, 64, 0.14, 6) }
  }, [])
  useEffect(() => () => string.geometry.dispose(), [string])
  const pulses = useRef<(Mesh | null)[]>([])

  useFrame(({ clock }) => {
    const time = calm() ? 0 : clock.elapsedTime
    pulses.current.forEach((pulse, index) => {
      if (!pulse) return
      // One goes up while the next one comes down, as the two ends talk.
      const share = mod(time * 0.11 + index / 3, 1)
      string.curve.getPoint(index % 2 ? 1 - share : share, pulse.position)
      pulse.scale.setScalar(0.7 + Math.sin(time * 9 + index) * 0.25)
    })
  })

  return (
    <>
      <group position={low} rotation={[0, 0.7, 0]}>
        <Thing parts={parts} name="ex_can" />
      </group>
      <group position={high} rotation={[0, -0.7, Math.PI]}>
        <Thing parts={parts} name="ex_can" />
      </group>
      <mesh geometry={string.geometry} raycast={noRaycast}>
        <meshBasicMaterial color="#fff2d8" />
      </mesh>
      {['#66efff', '#ff7ec1', '#ffd98a'].map((color, index) => (
        <mesh
          key={color}
          ref={(item) => {
            pulses.current[index] = item
          }}
          raycast={noRaycast}
        >
          <icosahedronGeometry args={[0.75, 1]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
    </>
  )
}

/** How far behind the last roof the landmark stands. */
const BEYOND = 17

/** What waits at the end of the way: the operator of the private lines, or the bell of the groups. */
function Landmark({ parts, way }: { parts: Parts; way: Way }) {
  const left = useRef<Group>(null)
  const right = useRef<Group>(null)
  const swing = useRef<Group>(null)

  useFrame(({ clock }) => {
    if (calm()) return
    const time = clock.elapsedTime
    left.current?.rotation.set(Math.sin(time * 1.3) * 0.2, Math.sin(time * 0.7) * 0.18, 0)
    right.current?.rotation.set(
      Math.sin(time * 1.1 + 2) * 0.2,
      Math.sin(time * 0.9 + 1) * 0.18,
      0,
    )
    if (swing.current) swing.current.rotation.z = Math.sin(time * 1.15) * 0.34
  })

  const place: [number, number, number] = [0, way.end.height - 0.4, -(way.end.to + BEYOND)]

  if (way.groups) {
    return (
      <group position={place}>
        <Thing parts={parts} name="ex_bell" />
        <group ref={swing} position={PIVOTS.ex_swing_move}>
          <Part mesh={parts.get('ex_swing_move')} />
        </group>
      </group>
    )
  }
  return (
    <group position={place}>
      <Thing parts={parts} name="ex_operator" />
      <group ref={left} position={PIVOTS.ex_armleft_move}>
        <Part mesh={parts.get('ex_armleft_move')} />
      </group>
      <group ref={right} position={PIVOTS.ex_armright_move}>
        <Part mesh={parts.get('ex_armright_move')} />
      </group>
    </group>
  )
}

/** The gates over the roofs. */
function Arches({ parts, way, roam }: { parts: Parts; way: Way; roam: RefObject<Roam> }) {
  const range = () =>
    way.roofs
      .filter(
        (roof) =>
          (roof.kind === 'street' || roof.kind === 'plaza') &&
          Math.abs(roof.from + roam.current.z) < 90,
      )
      .map((roof) => `${roof.from}:${roof.height}`)
      .join()
  const [shown, setShown] = useState(range)
  useFrame(() => {
    const next = range()
    if (next !== shown) setShown(next)
  })

  return (
    <>
      {shown
        .split(',')
        .filter(Boolean)
        .map((text) => {
          const [from, height] = text.split(':').map(Number)
          return (
            <group key={text} position={[0, height, -(from + 0.5)]}>
              <Thing parts={parts} name="ex_arch" />
            </group>
          )
        })}
    </>
  )
}

/** The table of a group, with a chair and a cup for every member. */
export function Table({ parts, at, members }: { parts: Parts; at: Stand; members: number }) {
  const radius = at.table ?? 1.4
  const chairs = Math.max(members, 1)
  const around = (dummy: Object3D, index: number, far: number, high: number) => {
    const angle = ((index + 0.5) / chairs) * Math.PI * 2
    dummy.position.set(Math.sin(angle) * far, high, Math.cos(angle) * far)
    dummy.rotation.y = angle
    // A very full table has narrower chairs.
    dummy.scale.setScalar(Math.min((Math.PI * 2 * (radius + 0.45)) / chairs / 0.62, 1))
  }
  return (
    <>
      <group scale={[radius, 1, radius]}>
        <Thing parts={parts} name="ex_table" />
      </group>
      <Copies
        parts={parts}
        names={['ex_chair_paint']}
        count={chairs}
        put={(dummy, index) => around(dummy, index, radius + 0.45, 0)}
      />
      <Copies
        parts={parts}
        names={['ex_cup_paint', 'ex_cup_glow']}
        count={chairs}
        put={(dummy, index) => around(dummy, index, radius - 0.34, 0.86)}
      />
    </>
  )
}

type Props = { parts: Parts; way: Way; roam: RefObject<Roam> }

/** Everything around the chats. */
export default function ExchangeMap({ parts, way, roam }: Props) {
  return (
    <>
      <Air parts={parts} roam={roam} />
      <Towns parts={parts} roam={roam} />
      <Roofs parts={parts} way={way} roam={roam} />
      <Arches parts={parts} way={way} roam={roam} />
      <Traffic parts={parts} roam={roam} />
      <Cans parts={parts} />
      <Landmark parts={parts} way={way} />
    </>
  )
}
