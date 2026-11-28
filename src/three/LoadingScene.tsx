import { Suspense } from 'react'
import type { Stage } from '../components/RingHall'
import type { ElementTheme } from '../lib/elements'
import type { Screen } from '../lib/loading'
import { drawScreen } from './loadingFace'
import { Part, Sky, Thing, useRoadParts } from './LoadingMap'
import RingStage from './RingStage'

type Props = Stage & {
  /** The screens of the open wing, in order. */
  screens: Screen[]
  /** Index of the chosen screen. */
  current: number
  wing: string
  theme: ElementTheme
}

const CLOUDS = [
  [-19, 3, -26],
  [17, 8, -32],
  [24, -1, -20],
  [-27, 11, -38],
] as const

/** The start of the Unfinished Road, behind the ring. */
function Backdrop() {
  const { parts, far } = useRoadParts()
  return (
    <>
      <Sky parts={parts} far={far} />
      <group position={[0, -0.14, 6]} scale={[1.6, 1, 1.2]}>
        <Thing parts={parts} name="road_deck" />
      </group>
      <group position={[-17, -2, -22]} rotation={[0, 0.4, 0]}>
        <Thing parts={parts} name="road_tree" />
      </group>
      <group position={[16, -3, -22]}>
        <Thing parts={parts} name="road_crane" />
      </group>
      {CLOUDS.map((at) => (
        <group key={at[0]} position={[...at]}>
          <Part parts={parts} name="road_cloud_paint" />
        </group>
      ))}
    </>
  )
}

/** A ring of loading screens, in the sky where they are made. */
export default function LoadingScene({ screens, current, wing, theme, ...stage }: Props) {
  return (
    <>
      <fog attach="fog" args={['#f2d5dc', 24, 90]} />
      <ambientLight color="#e4dcff" intensity={1.7} />
      <directionalLight color="#fff0d8" position={[-6, 10, 6]} intensity={1.5} />
      <Suspense fallback={null}>
        <Backdrop />
      </Suspense>
      <RingStage
        {...stage}
        items={screens}
        current={current}
        theme={theme}
        paint={drawScreen}
        group={wing}
      />
    </>
  )
}
