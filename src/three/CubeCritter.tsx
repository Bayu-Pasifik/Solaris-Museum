import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useAnimations, useGLTF } from '@react-three/drei'
import { useShared } from './shared'
import { LoopOnce, LoopRepeat, MathUtils, MeshBasicMaterial, type Group, type Mesh } from 'three'
import { playPop } from '../lib/ambience'
import { assetUrl } from '../lib/characters'
import { heightAt, isClear, onLand, type Cube } from '../lib/cubes'
import Sign from './Sign'

/** A cube that a visitor comes this near stops to greet them, until they are this far again. */
const NEAR = 3
const FAR = 4.2
/** A hop, in seconds of its clip: when the cube leaves the ground, lands and is ready again. */
const TAKE_OFF = 0.08
const LAND = 0.6
const READY = 0.85
/** How high a cube hops when its model has no clip for it, as the other clips do (metres). */
const HIGH = 0.8
/** How much room a cube keeps to the things and to the other cubes. */
const SIZE = 0.65

/** The face picture is a grid of three by three expressions. These are offsets into it. */
const CALM_FACE = [0, 0] as const
const GLAD_FACE = [0, 2 / 3] as const

/** Where every cube is and where it goes, by id, so they keep apart and can be visited. */
export type Places = Map<string, { x: number; z: number; toX: number; toZ: number }>

type State = {
  mode: 'rest' | 'hop' | 'greet'
  /** Seconds in this mode. */
  time: number
  /** How long this rest or greeting clip lasts. */
  wait: number
  x: number
  z: number
  fromX: number
  fromZ: number
  toX: number
  toZ: number
  heading: number
  /** The place that the cube is on its way to. */
  goalX: number
  goalZ: number
}

const between = (low: number, high: number) => low + Math.random() * (high - low)

/** A place somewhere on the island. */
function anywhere() {
  for (let attempt = 0; attempt < 40; attempt++) {
    const angle = Math.random() * Math.PI * 2
    const radius = Math.sqrt(Math.random()) * 30
    const x = Math.cos(angle) * radius
    const z = Math.sin(angle) * radius
    if (onLand(x, z, 2) && isClear(x, z, SIZE)) return { x, z }
  }
  return { x: 0, z: 12 }
}

/** The end of the next hop: toward the goal if there is room, or else to a side of that way. */
function nextHop(state: State, id: string, places: Places) {
  const toward = Math.atan2(state.goalX - state.x, state.goalZ - state.z) + between(-0.5, 0.5)
  const length = between(1.1, 2.4)
  for (const turn of [0, 0.6, -0.6, 1.3, -1.3, 2.1, -2.1, Math.PI]) {
    const x = state.x + Math.sin(toward + turn) * length
    const z = state.z + Math.cos(toward + turn) * length
    // The way is checked in the middle too, so a hop does not pass through a thing.
    const middle = isClear((x + state.x) / 2, (z + state.z) / 2, 0.2)
    if (!onLand(x, z, 2) || !isClear(x, z, SIZE) || !middle) continue
    const taken = [...places].some(
      ([other, at]) => other !== id && Math.hypot(x - at.toX, z - at.toZ) < SIZE * 2,
    )
    if (!taken) return { x, z, turned: turn !== 0 }
  }
}

type Props = {
  cube: Cube
  /** Where the cube first sits. */
  at: { x: number; z: number }
  places: RefObject<Places>
  /** Where the one that the cube can greet stands: the walker, or nobody. */
  visitor: RefObject<{ x: number; z: number } | undefined>
  /** True for the cube that was chosen from afar. It stops, and looks at the camera. */
  picked: boolean
  onPick: (id: string) => void
}

/** One cube that hops all over the island, and stops to greet who comes near. */
export default function CubeCritter({ cube, at, places, visitor, picked, onPick }: Props) {
  const body = useRef<Group>(null)
  const model = useRef<Group>(null)
  const shadow = useRef<Mesh>(null)
  const sign = useRef<Group>(null)
  const modelUrl = assetUrl(cube.model)
  const { scene, animations } = useGLTF(modelUrl, false, true)
  useShared(modelUrl, scene)
  const { actions } = useAnimations(animations, model)
  const [greeting, setGreeting] = useState(false)
  /** Every cube keeps its own pace, so they do not hop in step. */
  const pace = useMemo(() => between(0.9, 1.15), [])

  const state = useRef<State>(null)
  state.current ??= {
    mode: 'rest',
    time: 0,
    wait: between(0, 1.5),
    x: at.x,
    z: at.z,
    fromX: at.x,
    fromZ: at.z,
    toX: at.x,
    toZ: at.z,
    heading: between(-Math.PI, Math.PI),
    goalX: at.x,
    goalZ: at.z,
  }

  const face = useMemo(() => {
    let found: MeshBasicMaterial | undefined
    scene.traverse((object) => {
      // Skinned meshes move away from their bind-pose bounds, so skip frustum culling.
      object.frustumCulled = false
      const material = (object as Mesh).material
      if (material instanceof MeshBasicMaterial && /face$/i.test(material.name)) found = material
    })
    return found
  }, [scene])

  /** Starts a clip, with a short blend from the one before. */
  const playing = useRef('')
  const play = (name: string, once: boolean) => {
    const next = actions[name]
    if (!next) return
    const last = actions[playing.current]
    if (last && last !== next) last.fadeOut(0.15)
    next.reset()
    next.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity)
    next.clampWhenFinished = once
    next.timeScale = once && name === 'Jump01' ? pace : 1
    if (last && last !== next) next.fadeIn(0.15)
    next.play()
    playing.current = name
  }

  useEffect(() => {
    playing.current = ''
    play('Stand01', false)
    const map = places.current
    return () => {
      map.delete(cube.id)
    }
  }, [actions])

  useEffect(() => {
    face?.map?.offset.set(...(greeting ? GLAD_FACE : CALM_FACE))
    if (greeting) playPop()
  }, [face, greeting])

  useFrame(({ camera }, delta) => {
    const now = state.current!
    const step = Math.min(delta, 0.05)
    const walker = visitor.current
    const away = walker ? Math.hypot(walker.x - now.x, walker.z - now.z) : Infinity
    const wanted = picked || away < (now.mode === 'greet' ? FAR : NEAR)
    now.time += step

    // A cube in the air lands first.
    if (wanted && now.mode === 'rest') {
      now.mode = 'greet'
      now.time = 0
      const cheer = actions.Cheer01
      now.wait = cheer ? cheer.getClip().duration : 0
      play(cheer ? 'Cheer01' : 'Stand01', Boolean(cheer))
      setGreeting(true)
    } else if (now.mode === 'greet') {
      if (!wanted && now.time > 0.6) {
        now.mode = 'rest'
        now.time = 0
        now.wait = between(0.2, 0.6)
        play('Stand01', false)
        setGreeting(false)
      } else {
        if (now.wait && now.time > now.wait) {
          now.wait = 0
          play('Stand01', false)
        }
        // It turns the shortest way to who it greets.
        const to = !picked && walker ? walker : camera.position
        const way = Math.atan2(to.x - now.x, to.z - now.z) - now.heading
        now.heading += Math.atan2(Math.sin(way), Math.cos(way)) * (1 - Math.exp(-9 * step))
      }
    } else if (now.mode === 'rest' && now.time > now.wait) {
      if (Math.hypot(now.goalX - now.x, now.goalZ - now.z) < 2) {
        const goal = anywhere()
        now.goalX = goal.x
        now.goalZ = goal.z
      }
      const hop = nextHop(now, cube.id, places.current)
      if (hop) {
        // A goal behind a thing is given up, so that no cube hops against it for ever.
        if (hop.turned && Math.random() < 0.25) {
          const goal = anywhere()
          now.goalX = goal.x
          now.goalZ = goal.z
        }
        now.mode = 'hop'
        now.time = 0
        now.fromX = now.x
        now.fromZ = now.z
        now.toX = hop.x
        now.toZ = hop.z
        play(actions.Jump01 ? 'Jump01' : 'Stand01', Boolean(actions.Jump01))
      } else {
        const goal = anywhere()
        now.goalX = goal.x
        now.goalZ = goal.z
        now.time = 0
      }
    }

    let lift = 0
    if (now.mode === 'hop') {
      const clip = now.time * pace
      const air = MathUtils.clamp((clip - TAKE_OFF) / (LAND - TAKE_OFF), 0, 1)
      now.x = MathUtils.lerp(now.fromX, now.toX, air)
      now.z = MathUtils.lerp(now.fromZ, now.toZ, air)
      lift = Math.sin(air * Math.PI) * HIGH
      const way = Math.atan2(now.toX - now.fromX, now.toZ - now.fromZ) - now.heading
      now.heading += Math.atan2(Math.sin(way), Math.cos(way)) * (1 - Math.exp(-18 * step))
      if (clip > READY) {
        now.mode = 'rest'
        now.time = 0
        now.wait = Math.random() < 0.12 ? between(1, 2.5) : between(0.05, 0.6)
        play('Stand01', false)
      }
    }

    const ground = heightAt(now.x, now.z)
    body.current?.position.set(now.x, ground, now.z)
    if (model.current) {
      model.current.rotation.y = now.heading
      // A clip for the hop lifts the cube by itself.
      model.current.position.y = actions.Jump01 ? 0 : lift
    }
    shadow.current?.scale.setScalar(1 - (lift / HIGH) * 0.35)
    sign.current?.quaternion.copy(camera.quaternion)
    places.current.set(cube.id, {
      x: now.x,
      z: now.z,
      toX: now.mode === 'hop' ? now.toX : now.x,
      toZ: now.mode === 'hop' ? now.toZ : now.z,
    })
  })

  const click = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    // A drag that looks around also ends in a click.
    if (event.delta <= 6) onPick(cube.id)
  }

  return (
    <group ref={body} position={[at.x, heightAt(at.x, at.z), at.z]}>
      <mesh ref={shadow} position={[0, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.55, 32]} />
        <meshBasicMaterial color="#1d1a4a" transparent opacity={0.2} depthWrite={false} />
      </mesh>
      <group ref={model}>
        <primitive object={scene} />
      </group>
      {/* A skinned mesh is slow to hit with the pointer, so a box around it takes the clicks. */}
      <mesh position={[0, 0.45, 0]} onClick={click}>
        <boxGeometry args={[1.2, 0.9, 1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {greeting && (
        <group ref={sign} position={[0, 1.2, 0]} scale={0.45}>
          <Sign solid title={cube.name} shadow="#8ad8ff" position={[0, 0, 0]} />
        </group>
      )}
    </group>
  )
}
