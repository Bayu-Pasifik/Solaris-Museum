import { Suspense } from 'react'
import type { Stage } from '../components/RingHall'
import type { Dialogue } from '../lib/dialogues'
import type { ElementTheme } from '../lib/elements'
import { Part, Sky, Thing, useChatterParts } from './ChatterMap'
import { drawDialogue } from './dialogueFace'
import RingStage from './RingStage'

type Props = Stage & {
  /** The groups of the open wing, in order. */
  dialogues: Dialogue[]
  /** Index of the chosen group. */
  current: number
  wing: string
  theme: ElementTheme
}

/** A square of the market, with the bell tower behind the ring. */
function Backdrop() {
  const { parts, tint } = useChatterParts()
  const stalls = [
    { name: 'tea', x: -9, z: -9, color: '#e4604f' },
    { name: 'fruit', x: 9, z: -9, color: '#49b3a8' },
    { name: 'paper', x: -12, z: -2, color: '#6c80d8' },
    { name: 'bread', x: 12, z: -2, color: '#ff9d3c' },
  ]
  return (
    <>
      <Sky parts={parts} />
      {[0, 1, 2, 3, 4].map((index) => (
        <group key={index} position={[0, -0.02, 8 - index * 8]}>
          <Thing parts={parts} name="street" />
        </group>
      ))}
      <group position={[0, 0, -32]}>
        <Thing parts={parts} name="tower" />
      </group>
      {stalls.map(({ name, x, z, color }) => (
        <group key={name} position={[x, 0, z]} rotation={[0, -Math.sign(x) * 0.8, 0]}>
          <Thing parts={parts} name={name} />
          <Part parts={parts} name={`chatter_${name}_tint`} material={tint(color)} />
        </group>
      ))}
      {[-1, 1].map((side) => (
        <group key={side}>
          <group position={[side * 13, 0, -20]} rotation={[0, -side * 0.6, 0]}>
            <Thing parts={parts} name={side < 0 ? 'cottage' : 'shop'} />
          </group>
          <group position={[side * 19, 0, -9]} rotation={[0, -side * 1.1, 0]}>
            <Thing parts={parts} name="tall" />
          </group>
        </group>
      ))}
      <group position={[0, 5.6, -12]}>
        <Part parts={parts} name="chatter_bunting_paint" />
      </group>
    </>
  )
}

/** A ring of groups, on the square of the market. */
export default function DialoguesScene({ dialogues, current, wing, theme, ...stage }: Props) {
  return (
    <>
      <fog attach="fog" args={['#e2eee6', 28, 95]} />
      <ambientLight color="#fff2e4" intensity={1.7} />
      <directionalLight color="#ffe6bd" position={[-6, 10, 6]} intensity={1.5} />
      <Suspense fallback={null}>
        <Backdrop />
      </Suspense>
      <RingStage
        {...stage}
        items={dialogues}
        current={current}
        theme={theme}
        paint={drawDialogue}
        group={wing}
      />
    </>
  )
}
