import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import {
  Box3,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three'
import type { ElementTheme } from '../../lib/elements'

/** What the loader tells the crystal in every frame. */
export type Clock = {
  /** How far the crystal is put together, from 0 to 1. */
  shown: number
  /** Seconds since the crystal began to burst, or less than 0 before that. */
  burst: number
}

/** Seconds that the crystal draws itself together before it bursts. */
export const CHARGE = 0.35
/** Seconds that the pieces fly. */
export const FLIGHT = 1

/** A fixed spread of numbers from 0 to 1, so the pieces start the same way on every visit. */
const spread = (index: number, salt: number) =>
  Math.abs((Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453) % 1)

const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value))
  return t * t * (3 - 2 * t)
}

type Props = {
  /** The file of the broken crystal, built by scripts/build-loader.py. */
  url: string
  theme: ElementTheme
  clock: RefObject<Clock>
}

/** The crystal of an element: scattered over the screen, put together, and burst apart. */
export default function Crystal({ url, theme, clock }: Props) {
  const { scene } = useGLTF(url, false, true)
  const group = useRef<Group>(null)
  const viewport = useThree((state) => state.viewport)

  const { pieces, materials, edges } = useMemo(() => {
    const materials = [theme.accent, theme.pale, theme.deep].map(
      (color) =>
        new MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.2,
          metalness: 0.35,
          roughness: 0.22,
          flatShading: true,
          side: DoubleSide,
        }),
    )
    const edges = new LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 })

    // The loaded model is shared, so a copy of it is moved.
    const model = scene.clone(true)
    model.updateMatrixWorld(true)
    const meshes: Mesh[] = []
    model.traverse((object) => {
      if (object instanceof Mesh) meshes.push(object)
    })

    const pieces = meshes.map((mesh, index) => {
      mesh.material = materials[index % 7 === 0 ? 2 : index % 2]
      mesh.add(new LineSegments(new EdgesGeometry(mesh.geometry, 25), edges))
      // Each piece turns around its own middle.
      const home = new Box3().setFromObject(mesh).getCenter(new Vector3())
      const pivot = new Group()
      pivot.position.copy(home)
      pivot.updateMatrixWorld()
      pivot.attach(mesh)
      return {
        pivot,
        home,
        axis: new Vector3(
          spread(index, 1) - 0.5,
          spread(index, 2) - 0.5,
          spread(index, 3) - 0.5,
        ).normalize(),
        angle: index * 2.39996,
        reach: 0.4 + spread(index, 4) * 0.6,
        depth: spread(index, 5) * 4.5 - 2.8,
        speed: 0.12 + spread(index, 6) * 0.3,
      }
    })
    // The pieces of the middle arrive first, and those of the rim last.
    pieces.sort((a, b) => a.home.length() - b.home.length())
    return { pieces, materials, edges }
  }, [scene, theme])

  useEffect(
    () => () => {
      for (const { pivot } of pieces) {
        pivot.traverse((object) => {
          if (object instanceof LineSegments) object.geometry.dispose()
        })
      }
      for (const material of [...materials, edges]) material.dispose()
    },
    [pieces, materials, edges],
  )

  useFrame((state) => {
    const root = group.current
    if (!root) return
    const { shown, burst } = clock.current
    const time = state.clock.elapsedTime
    const charge = smooth(burst / CHARGE)
    const flight = Math.max(0, (burst - CHARGE) / FLIGHT)
    // The crystal fits a narrow screen, and shrinks for a moment before it bursts.
    const fit = Math.min(1.3, viewport.width / 2.8)
    root.scale.setScalar(fit * (burst < CHARGE ? 1 - charge * 0.2 : 0.8 + flight))
    root.position.y = 0.45 * (1 - smooth(flight))
    root.rotation.y = Math.sin(time * 0.7) * 0.5 * (1 - charge)

    pieces.forEach((piece, index) => {
      const delay = (index / pieces.length) * 0.65
      const arrived = smooth((shown - delay) / 0.35)
      const away = 1 - arrived
      const angle = piece.angle + time * piece.speed
      // Loose pieces circle over the whole screen.
      const x = Math.cos(angle) * (viewport.width / 2 / fit) * piece.reach
      const y = Math.sin(angle) * (viewport.height / 2 / fit) * piece.reach
      const { home, pivot } = piece
      pivot.position.set(
        home.x * arrived + x * away,
        home.y * arrived + y * away,
        home.z * arrived + piece.depth * away,
      )
      const out = flight * flight
      pivot.position.x += home.x * out * 9
      pivot.position.y += home.z * out * 9 + Math.sin(piece.angle) * out * 2
      pivot.position.z += out * (4 + piece.reach * 6)
      pivot.quaternion.setFromAxisAngle(
        piece.axis,
        away * (piece.angle + time * piece.speed * 6) + flight * 7,
      )
      pivot.scale.setScalar(1 + away * 0.45)
    })
    // A finished crystal begins to glow. The flying pieces cool, so their facets show.
    const glow = 0.2 + smooth((shown - 0.9) / 0.1) * 0.2 + charge * 0.7 * (1 - smooth(flight * 2))
    for (const material of materials) material.emissiveIntensity = glow
  })

  return (
    <group ref={group}>
      {pieces.map(({ pivot }) => (
        <primitive key={pivot.uuid} object={pivot} />
      ))}
    </group>
  )
}
