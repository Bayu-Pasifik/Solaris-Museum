import { Suspense } from 'react'
import type { Stage } from '../components/RingHall'
import type { ElementTheme } from '../lib/elements'
import type { Item } from '../lib/items'
import { drawItem } from './itemFace'
import RingStage from './RingStage'
import { Sky, Thing, useSatchelParts } from './SatchelMap'

type Props = Stage & {
  /** The items of the open wing, in order. */
  items: Item[]
  /** Index of the chosen item. */
  current: number
  wing: string
  theme: ElementTheme
}

/** A corner of the table, with the satchel behind the ring. */
function Backdrop() {
  const { parts } = useSatchelParts()
  return (
    <>
      <Sky parts={parts} />
      {[0, 1, 2, 3, 4].map((index) => (
        <group key={index} position={[0, -0.05, 4 - index * 8]}>
          <Thing parts={parts} name="table" />
        </group>
      ))}
      <group position={[0, -0.05, -24]}>
        <Thing parts={parts} name="bag" />
      </group>
      <group position={[-14, 0, -14]} rotation={[0, 0.6, 0]}>
        <Thing parts={parts} name="jar" />
      </group>
      <group position={[14, 0, -13]} rotation={[0, -0.6, 0]}>
        <Thing parts={parts} name="coins" />
      </group>
    </>
  )
}

/** A ring of items, on the table where they fell. */
export default function ItemsScene({ items, current, wing, theme, ...stage }: Props) {
  return (
    <>
      <fog attach="fog" args={['#9a5c72', 24, 90]} />
      <ambientLight color="#ffe3d6" intensity={1.5} />
      <directionalLight color="#ffd9a8" position={[-6, 10, 6]} intensity={1.6} />
      <Suspense fallback={null}>
        <Backdrop />
      </Suspense>
      <RingStage
        {...stage}
        items={items}
        current={current}
        theme={theme}
        paint={drawItem}
        group={wing}
      />
    </>
  )
}
