import { useTitle } from '../lib/title'
import { layOut, spotAtStand, START, themeOf, WINGS, type Screen } from '../lib/loading'
import type { WalkChoice } from '../lib/walkChoice'
import RoadScene from '../three/RoadScene'
import ScreenReport from './ScreenReport'
import WingWalk, { type Hall } from './WingWalk'

/** The Loading Screens room as a hall: a stretch of road for every part of the journey. */
const ROAD: Hall<Screen> = {
  theme: themeOf,
  note: ({ tips }) => `${tips.length} ${tips.length === 1 ? 'tip' : 'tips'}`,
  spot: (index, third, list) => spotAtStand(layOut(list.length).stands[index], third),
  // The strip has no rows here: every screen is its own.
  rowOf: (index) => index,
  rowStart: (row) => row,
  start: START,
  Scene: RoadScene,
}

type Props = {
  screens: Screen[]
  /** The screen from the address of the page. */
  currentId?: string
  walk: WalkChoice
}

/** The Loading Screens room that is walked through, along a road that is still being built. */
export default function LoadingWalk({ screens, currentId, walk }: Props) {
  useTitle(screens.find((screen) => screen.id === currentId)?.name ?? 'Loading Screens')

  return (
    <WingWalk
      title="Loading Screens"
      base="/loading"
      noun={['screen', 'screens']}
      items={screens}
      wingOf={({ wing }) => wing}
      order={WINGS}
      hall={ROAD}
      currentId={currentId}
      walk={walk}
      still="Ring"
      face
      report={(screen) => <ScreenReport key={screen.id} screen={screen} />}
    />
  )
}
