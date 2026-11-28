import { useMemo } from 'react'
import type { Contact } from '../lib/chats'
import {
  callersOf,
  colorsOf,
  compare,
  layOut,
  spotAtStand,
  START,
  wingOf,
  WINGS,
  type Caller,
} from '../lib/exchange'
import { useTitle } from '../lib/title'
import type { WalkChoice } from '../lib/walkChoice'
import ExchangeScene from '../three/ExchangeScene'
import ChatWindow from './ChatWindow'
import WingWalk, { type Hall } from './WingWalk'

/** The first words of a chat, as much as fits below its name in the strip. */
const short = (text: string) => {
  const plain = text.replace(/<\/?s>/g, '')
  return plain.length > 26 ? `${plain.slice(0, 24).trimEnd()}…` : plain
}

/** The Messages room as a hall: the roofs of the private lines, and those of the groups. */
const EXCHANGE: Hall<Caller> = {
  theme: colorsOf,
  note: ({ contact }) =>
    contact.members ? `${contact.members} people` : short(contact.preview) || 'Private chat',
  spot: (index, third, list) => spotAtStand(layOut(list).stands[index], third),
  // The strip has no rows here: every chat is its own.
  rowOf: (index) => index,
  rowStart: (row) => row,
  start: START,
  Scene: ExchangeScene,
}

type Props = {
  contacts: Contact[]
  /** The contact from the address of the page. */
  currentId?: string
  walk: WalkChoice
}

/** The Messages room that is walked through, over the roofs of a telephone city. */
export default function MessagesWalk({ contacts, currentId, walk }: Props) {
  const callers = useMemo(() => callersOf(contacts), [contacts])
  useTitle(callers.find((caller) => caller.id === currentId)?.name ?? 'Messages')

  return (
    <WingWalk
      title="Messages"
      base="/messages"
      noun={['chat', 'chats']}
      items={callers}
      wingOf={wingOf}
      order={WINGS}
      compare={compare}
      hall={EXCHANGE}
      currentId={currentId}
      walk={walk}
      still="Ring"
      report={({ contact }) => <ChatWindow key={contact.id} contact={contact} />}
    />
  )
}
