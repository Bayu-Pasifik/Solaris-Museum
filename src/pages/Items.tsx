import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCharacters } from '../lib/characters'
import { reveal } from '../lib/insets'
import { byFinest, themeOf, useItems, WINGS, type Item } from '../lib/items'
import { useTitle } from '../lib/title'
import { useWalkChoice } from '../lib/walkChoice'
import { wingsOf } from '../lib/wings'
import ItemReport from '../components/ItemReport'
import ItemsWalk from '../components/ItemsWalk'
import ModeSwitch from '../components/ModeSwitch'
import RingHall from '../components/RingHall'
import RingStrip from '../components/RingStrip'
import ItemsScene from '../three/ItemsScene'

const NONE: Item[] = []

export default function Items() {
  const { id } = useParams()
  const navigate = useNavigate()
  const state = useItems()
  const [query, setQuery] = useState('')
  const characters = useCharacters()
  const walk = useWalkChoice(characters.status === 'ready' ? characters.data : [])
  const walking = walk.mode !== 'tour' && state.status !== 'error'

  const data = state.status === 'ready' ? state.data : NONE
  const items = useMemo(() => [...data].sort(byFinest), [data])
  const wings = wingsOf(
    items.map((item) => item.wing),
    WINGS,
  )
  const current = id
    ? items.find((item) => item.id === id)
    : items.find((item) => item.wing === wings[0])
  useTitle((id && current?.name) || 'Items')
  const wing = current?.wing ?? wings[0] ?? ''
  const shelf = items.filter((item) => item.wing === wing)
  const index = shelf.findIndex((item) => item.id === current?.id)
  const theme = themeOf(
    current ?? { id: '', name: '', type: '', wing, rarity: 1, picture: '' },
  )

  // A search looks through every wing, in the names, the kinds and the texts.
  const text = query.trim().toLowerCase()
  const matches = text
    ? items.filter((item) =>
        [item.name, item.type, item.effect, item.story].some((part) =>
          part?.toLowerCase().includes(text),
        ),
      )
    : shelf

  if (walking) {
    if (state.status === 'loading') return <p className="notice">Loading data…</p>
    return <ItemsWalk items={data} currentId={id} walk={walk} />
  }

  return (
    <RingHall
      name="cloud-hall items-hall"
      theme={theme}
      base="/items"
      back={{ to: '/', label: 'Lobby' }}
      links={<ModeSwitch walk={walk} onChoose={walk.choose} still="Ring" />}
      title="Items"
      subtitle="What a traveller carries"
      switches={{
        label: 'Wing',
        children: wings.map((name) => (
          <button
            key={name}
            type="button"
            className="pill"
            lang="en"
            aria-pressed={name === wing}
            ref={name === wing ? reveal : undefined}
            onClick={() => {
              setQuery('')
              const first = items.find((item) => item.wing === name)
              if (first) navigate(`/items/${first.id}`, { replace: true })
            }}
          >
            {name}
          </button>
        )),
      }}
      ids={shelf.map((item) => item.id)}
      current={current?.id}
      noun="Item"
      notice={
        state.status === 'loading' ? (
          <p className="notice">Loading data…</p>
        ) : state.status === 'error' ? (
          <p className="notice" role="alert">
            Could not load item data ({state.message}). Check that data/items.json exists.
          </p>
        ) : (
          !current && <p className="notice">Item not found.</p>
        )
      }
      caption={
        current && {
          title: current.name,
          detail: `${current.type} · ${index + 1} of ${shelf.length}`,
          action: 'View item',
        }
      }
      scene={(stage) => (
        <ItemsScene {...stage} items={shelf} current={index} wing={wing} theme={theme} />
      )}
      strip={(pick) => (
        <RingStrip
          label="Item list"
          search="Search items"
          base="/items"
          // A short word can match most of the table, which is too much for one strip.
          entries={matches.slice(0, 500).map((item) => ({
            id: item.id,
            title: item.name,
            detail: <bdi lang="en">{item.type}</bdi>,
            picture: item.picture,
          }))}
          current={current?.id}
          query={query}
          onQuery={setQuery}
          onPick={pick}
          count={`${matches.length} of ${items.length} items`}
          list={text || wing}
          hint="Drag or scroll to browse · click a panel to open the item"
        />
      )}
      report={current && <ItemReport item={current} />}
      reportLabel="Item"
    />
  )
}
