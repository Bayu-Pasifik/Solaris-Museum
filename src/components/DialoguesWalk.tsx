import {
  byTalk,
  groupAt,
  noteOf,
  spotAtGroup,
  START,
  themeOf,
  WINGS,
  type Dialogue,
} from '../lib/dialogues'
import { useTitle } from '../lib/title'
import type { WalkChoice } from '../lib/walkChoice'
import ChatterScene from '../three/ChatterScene'
import DialogueReport from './DialogueReport'
import WingWalk, { type Hall } from './WingWalk'

/** The Dialogues room as a hall: a market street for every region. */
const MARKET: Hall<Dialogue> = {
  theme: themeOf,
  note: noteOf,
  spot: (index, third) => spotAtGroup(groupAt(index), third),
  // Every group has a place of its own along the way.
  rowOf: (index) => index,
  rowStart: (row) => row,
  start: START,
  Scene: ChatterScene,
}

type Props = {
  dialogues: Dialogue[]
  /** The group from the address of the page. */
  currentId?: string
  walk: WalkChoice
}

/** The Dialogues room that is walked through, over a market street full of talk. */
export default function DialoguesWalk({ dialogues, currentId, walk }: Props) {
  useTitle(dialogues.find((item) => item.id === currentId)?.name ?? 'Dialogues')

  return (
    <WingWalk
      title="Dialogues"
      base="/dialogues"
      noun={['group', 'groups']}
      items={dialogues}
      wingOf={({ wing }) => wing}
      order={WINGS}
      compare={byTalk}
      hall={MARKET}
      currentId={currentId}
      walk={walk}
      still="Ring"
      face
      report={(dialogue) => <DialogueReport key={dialogue.id} dialogue={dialogue} />}
    />
  )
}
