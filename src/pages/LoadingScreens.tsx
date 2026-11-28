import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCharacters } from '../lib/characters'
import { reveal } from '../lib/insets'
import { themeOf, useScreens, WINGS, type Screen } from '../lib/loading'
import { useTitle } from '../lib/title'
import { useWalkChoice } from '../lib/walkChoice'
import { wingsOf } from '../lib/wings'
import LoadingWalk from '../components/LoadingWalk'
import ModeSwitch from '../components/ModeSwitch'
import RingHall from '../components/RingHall'
import RingStrip from '../components/RingStrip'
import ScreenReport from '../components/ScreenReport'
import LoadingScene from '../three/LoadingScene'

const NONE: Screen[] = []

export default function LoadingScreens() {
  const { id } = useParams()
  const navigate = useNavigate()
  const state = useScreens()
  const [query, setQuery] = useState('')
  const characters = useCharacters()
  const walk = useWalkChoice(characters.status === 'ready' ? characters.data : [])
  const walking = walk.mode !== 'tour' && state.status !== 'error'

  const screens = state.status === 'ready' ? state.data : NONE
  const wings = wingsOf(
    screens.map((screen) => screen.wing),
    WINGS,
  )
  const current = id
    ? screens.find((screen) => screen.id === id)
    : screens.find((screen) => screen.wing === wings[0])
  useTitle((id && current?.name) || 'Loading Screens')
  const wing = current?.wing ?? wings[0] ?? ''
  const shelf = screens.filter((screen) => screen.wing === wing)
  const index = shelf.findIndex((screen) => screen.id === current?.id)
  const theme = themeOf(current ?? { id: '', name: '', wing, picture: '', tips: [] })

  // A search looks through every wing, in the names and in the tips.
  const text = query.trim().toLowerCase()
  const matches = text
    ? screens.filter(
        (screen) =>
          screen.name.toLowerCase().includes(text) ||
          screen.tips.some((tip) => `${tip.title}\n${tip.text}`.toLowerCase().includes(text)),
      )
    : shelf

  if (walking) {
    if (state.status === 'loading') return <p className="notice">Loading data…</p>
    return <LoadingWalk screens={screens} currentId={id} walk={walk} />
  }

  return (
    <RingHall
      name="cloud-hall"
      theme={theme}
      base="/loading"
      back={{ to: '/', label: 'Lobby' }}
      links={<ModeSwitch walk={walk} onChoose={walk.choose} still="Ring" />}
      title="Loading Screens"
      subtitle="Pictures between places"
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
              const first = screens.find((screen) => screen.wing === name)
              if (first) navigate(`/loading/${first.id}`, { replace: true })
            }}
          >
            {name}
          </button>
        )),
      }}
      ids={shelf.map((screen) => screen.id)}
      current={current?.id}
      noun="Screen"
      notice={
        state.status === 'loading' ? (
          <p className="notice">Loading data…</p>
        ) : state.status === 'error' ? (
          <p className="notice" role="alert">
            Could not load loading screen data ({state.message}). Check that data/loading.json
            exists.
          </p>
        ) : (
          !current && <p className="notice">Screen not found.</p>
        )
      }
      caption={
        current && {
          title: current.name,
          detail: `${wing} · ${index + 1} of ${shelf.length}`,
          action: 'View screen',
        }
      }
      scene={(stage) => (
        <LoadingScene {...stage} screens={shelf} current={index} wing={wing} theme={theme} />
      )}
      strip={(pick) => (
        <RingStrip
          label="Screen list"
          search="Search screens and tips"
          base="/loading"
          entries={matches.map((screen) => ({
            id: screen.id,
            title: screen.name,
            detail: <bdi lang="en">{screen.wing}</bdi>,
            picture: screen.picture,
          }))}
          current={current?.id}
          query={query}
          onQuery={setQuery}
          onPick={pick}
          count={`${matches.length} of ${screens.length} screens`}
          list={text || wing}
          hint="Drag or scroll to browse · click a panel to open the screen"
        />
      )}
      report={current && <ScreenReport screen={current} />}
      reportLabel="Loading screen"
    />
  )
}
