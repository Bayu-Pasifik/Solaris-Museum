import { useTitle } from '../lib/title'
import {
  byFinest,
  PER_ROW,
  spotAtStand,
  standAt,
  START,
  themeOf,
  WINGS,
  type Item,
} from '../lib/items'
import type { WalkChoice } from '../lib/walkChoice'
import SatchelScene from '../three/SatchelScene'
import ItemReport from './ItemReport'
import WingWalk, { type Hall } from './WingWalk'

/** The Items room as a hall: a stretch of the table for every wing. */
const SATCHEL: Hall<Item> = {
  theme: themeOf,
  note: ({ type, rarity }) => `${type} · ${rarity}★`,
  spot: (index, third) => spotAtStand(standAt(index), third),
  rowOf: (index) => Math.floor(index / PER_ROW),
  rowStart: (row) => row * PER_ROW,
  start: START,
  Scene: SatchelScene,
}

type Props = {
  items: Item[]
  /** The item from the address of the page. */
  currentId?: string
  walk: WalkChoice
}

/** The Items room that is walked through, over the table where a satchel has spilled. */
export default function ItemsWalk({ items, currentId, walk }: Props) {
  useTitle(items.find((item) => item.id === currentId)?.name ?? 'Items')

  return (
    <WingWalk
      title="Items"
      base="/items"
      noun={['item', 'items']}
      items={items}
      wingOf={({ wing }) => wing}
      order={WINGS}
      compare={byFinest}
      hall={SATCHEL}
      currentId={currentId}
      walk={walk}
      still="Ring"
      face
      report={(item) => <ItemReport key={item.id} item={item} />}
    />
  )
}
