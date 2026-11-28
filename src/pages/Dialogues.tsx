import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCharacters } from '../lib/characters'
import { byTalk, noteOf, themeOf, useDialogues, WINGS, type Dialogue } from '../lib/dialogues'
import { reveal } from '../lib/insets'
import { useTitle } from '../lib/title'
import { useWalkChoice } from '../lib/walkChoice'
import { wingsOf } from '../lib/wings'
import DialogueReport from '../components/DialogueReport'
import DialoguesWalk from '../components/DialoguesWalk'
import ModeSwitch from '../components/ModeSwitch'
import RingHall from '../components/RingHall'
import RingStrip from '../components/RingStrip'
import DialoguesScene from '../three/DialoguesScene'

const NONE: Dialogue[] = []

export default function Dialogues() {
  const { id } = useParams()
  const navigate = useNavigate()
  const state = useDialogues()
  const [query, setQuery] = useState('')
  const characters = useCharacters()
  const walk = useWalkChoice(characters.status === 'ready' ? characters.data : [])
  const walking = walk.mode !== 'tour' && state.status !== 'error'

  const data = state.status === 'ready' ? state.data : NONE
  const dialogues = useMemo(() => [...data].sort(byTalk), [data])
  const wings = wingsOf(
    dialogues.map((item) => item.wing),
    WINGS,
  )
  const current = id
    ? dialogues.find((item) => item.id === id)
    : dialogues.find((item) => item.wing === wings[0])
  useTitle((id && current?.name) || 'Dialogues')
  const wing = current?.wing ?? wings[0] ?? ''
  const shelf = dialogues.filter((item) => item.wing === wing)
  const index = shelf.findIndex((item) => item.id === current?.id)
  const theme = themeOf({ wing })

  // A search looks through every wing, in the names of the speakers and the line shown.
  const text = query.trim().toLowerCase()
  const matches = text
    ? dialogues.filter((item) =>
        [item.name, item.quote, ...item.speakers].some((part) =>
          part.toLowerCase().includes(text),
        ),
      )
    : shelf

  if (walking) {
    if (state.status === 'loading') return <p className="notice">Loading data…</p>
    return <DialoguesWalk dialogues={data} currentId={id} walk={walk} />
  }

  return (
    <RingHall
      name="cloud-hall dialogues-hall"
      theme={theme}
      base="/dialogues"
      back={{ to: '/', label: 'Lobby' }}
      links={<ModeSwitch walk={walk} onChoose={walk.choose} still="Ring" />}
      title="Dialogues"
      subtitle="Overheard in the streets"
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
              const first = dialogues.find((item) => item.wing === name)
              if (first) navigate(`/dialogues/${first.id}`, { replace: true })
            }}
          >
            {name}
          </button>
        )),
      }}
      ids={shelf.map((item) => item.id)}
      current={current?.id}
      noun="Group"
      notice={
        state.status === 'loading' ? (
          <p className="notice">Loading data…</p>
        ) : state.status === 'error' ? (
          <p className="notice" role="alert">
            Could not load dialogue data ({state.message}). Check that data/dialogues.json exists.
          </p>
        ) : (
          !current && <p className="notice">Dialogue not found.</p>
        )
      }
      caption={
        current && {
          title: current.name,
          detail: `${wing} · ${index + 1} of ${shelf.length}`,
          action: 'Read talks',
        }
      }
      scene={(stage) => (
        <DialoguesScene {...stage} dialogues={shelf} current={index} wing={wing} theme={theme} />
      )}
      strip={(pick) => (
        <RingStrip
          label="Dialogue list"
          search="Search speakers"
          base="/dialogues"
          entries={matches.map((item) => ({
            id: item.id,
            title: item.name,
            detail: noteOf(item),
          }))}
          current={current?.id}
          query={query}
          onQuery={setQuery}
          onPick={pick}
          count={`${matches.length} of ${dialogues.length} groups`}
          list={text || wing}
          hint="Drag or scroll to browse · click a panel to read the talks"
        />
      )}
      report={current && <DialogueReport key={current.id} dialogue={current} />}
      reportLabel="Dialogue"
    />
  )
}
