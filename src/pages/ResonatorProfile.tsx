import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'
import { Link, useParams } from 'react-router'
import { assetUrl, useCharacters, useJson, type Character } from '../lib/characters'
import { themeOf, type ElementTheme } from '../lib/elements'
import { useTerms } from '../lib/glossary'
import { MOTION } from '../lib/gsap'
import { isProfile, type Profile } from '../lib/profiles'
import { tint } from '../lib/sakuga'
import { useTitle } from '../lib/title'
import Avatar from '../components/Avatar'
import Disclaimer from '../components/Disclaimer'
import GameText from '../components/GameText'
import SearchButton from '../components/SearchButton'
import SoundButton from '../components/SoundButton'
import VoicePanel from '../components/VoicePanel'
import Art from '../components/landing/Art'
import ChainDeck from '../components/landing/ChainDeck'
import HeroArt from '../components/landing/HeroArt'
import IntroLoader, { type ArtLoad } from '../components/landing/IntroLoader'
import ShowStage from '../components/landing/ShowStage'
import { stepsOf } from '../components/landing/steps'
import { useDeck } from '../components/landing/useDeck'
import './ResonatorProfile.css'

/** Game text without its markup, for single lines. */
const plain = (text: string) => text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()

type SlideProps = { id: string; className?: string; children: ReactNode }

/** One screen of the page. What does not fit on it scrolls inside of it. */
function Slide({ id, className = '', children }: SlideProps) {
  return (
    <section className={`lp-slide ${className}`} data-slide={id}>
      <div className="lp-fit" data-scroll>
        <div className="lp-body">{children}</div>
      </div>
    </section>
  )
}

function Intro({ character, profile }: { character: Character; profile: Profile | null }) {
  const { name, element, weapon, rarity } = character
  const introduction =
    plain(profile?.introduction ?? '') ||
    `${name} is a ${rarity}-star ${element} Resonator who fights with the ${weapon}.`
  const facts = [
    ['Birthday', profile?.birthday],
    ['Origin', profile?.country],
    ['Affiliation', profile?.faction],
  ].filter(([, value]) => value) as [string, string][]
  const counts = [
    ['Skills', profile?.skills.length ?? 0],
    ['Chain nodes', profile?.chain?.length ?? 0],
    ['Stories', profile?.stories.length ?? 0],
    ['Voice lines', profile?.voices.length ?? 0],
  ].filter(([, value]) => value) as [string, number][]

  return (
    <Slide id="profile" className="lp-profile">
      <div className="lp-intro">
        <div>
          <h2 data-lines lang="en">
            {profile?.nickname || `${element} Resonator`}
          </h2>
          <p className="lp-lead" data-in lang="en">
            {introduction}
          </p>
          {facts.length > 0 && (
            <dl className="lp-facts">
              {facts.map(([label, value]) => (
                <div key={label} data-in>
                  <dt>{label}</dt>
                  <dd lang="en">{plain(value)}</dd>
                </div>
              ))}
            </dl>
          )}
          {!profile && <p role="alert">The profile of this character is not available yet.</p>}
        </div>
        <div className="lp-portrait-frame" data-in>
          <Art id={character.id} className="lp-portrait" />
        </div>
      </div>
      <ul className="lp-counts">
        {counts.map(([label, value]) => (
          <li key={label} data-in>
            <b data-count>{value}</b>
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </Slide>
  )
}

function Story({ character, profile }: { character: Character; profile: Profile }) {
  const terms = useTerms()
  return (
    <Slide id="story" className="lp-pale">
      <h2 data-lines>The story of {character.name}</h2>
      <div className="lp-stories">
        {profile.stories.map((story) => (
          // One name for all of them: opening a story closes the one that was open.
          <details key={story.title} name="story" data-in>
            <summary lang="en">{story.title}</summary>
            <GameText text={terms.link(story.text, new Set())} terms={terms.byId} />
          </details>
        ))}
      </div>
    </Slide>
  )
}

type DeckProps = {
  character: Character
  /** Null when the profile of the character could not be loaded. */
  profile: Profile | null
  others: Character[]
  theme: ElementTheme
  /** The loading screen still covers the page. */
  held: boolean
  load: RefObject<ArtLoad>
}

/** The slides. It mounts only when its data is there, so the set of slides does not change. */
function Deck({ character, profile, others, theme, held, load }: DeckProps) {
  const page = useRef<HTMLDivElement>(null)
  // A visitor who asks for reduced motion reads an ordinary page.
  const [paged] = useState(() => window.matchMedia(MOTION).matches)
  const steps = stepsOf(profile?.skills ?? [])
  const chain = profile?.chain ?? []
  const stories = profile?.stories.length ?? 0
  const voices = profile?.voices ?? []
  const keepsakes = profile?.keepsakes ?? []
  /** The first sentence of the first voice line. */
  const quote = plain(voices[0]?.text ?? '').split(/(?<=[.!?])\s/)[0]

  // One entry for every place to stop at, with the slide it belongs to and its name.
  const stops = [
    { slide: 'hero', name: 'Opening' },
    { slide: 'element', name: character.element },
    { slide: 'profile', name: 'Profile' },
    ...(stories ? [{ slide: 'story', name: 'Story' }] : []),
    ...steps.map((step) => ({ slide: 'show', name: step.label })),
    ...(chain.length ? [{ slide: 'chain', name: 'Resonance Chain' }] : []),
    ...(voices.length ? [{ slide: 'voices', name: 'Voices' }] : []),
    ...(keepsakes.length ? [{ slide: 'keepsakes', name: 'Keepsakes' }] : []),
    { slide: 'outro', name: `More ${character.element}` },
  ]
  const { at, visible, go } = useDeck(
    page,
    stops.map((stop) => stop.slide),
    paged,
    held,
  )
  const first = stops.findIndex((stop) => stop.slide === 'show')
  const here = stops[at].slide
  // The step of the stage: before it the first one, after it the last one.
  const step = Math.max(0, Math.min(steps.length - 1, at - first))
  // The model also loads one stop ahead, and stays one stop behind.
  const near = !paged || visible.includes('show') || Math.abs(at - first - step) <= 1

  return (
    <div ref={page} className={paged ? 'lp-pages is-paged' : 'lp-pages'}>
      <section className="lp-slide lp-hero" data-slide="hero">
        <HeroArt character={character} play={paged && visible.includes('hero')} load={load} />
        <div className="lp-title">
          <h1 lang="en">{character.name}</h1>
          <p className="lp-stars" aria-label={`${character.rarity} stars`}>
            {'★'.repeat(character.rarity)}
          </p>
          <p className="lp-role" lang="en">
            {character.element} {character.weapon}
          </p>
        </div>
      </section>

      <section className="lp-slide lp-gate" data-slide="element" aria-label={character.element}>
        <p className="lp-element" lang="en">
          {character.element}
        </p>
      </section>

      <Intro character={character} profile={profile} />

      {profile && stories > 0 && <Story character={character} profile={profile} />}

      <ShowStage
        character={character}
        theme={theme}
        steps={steps}
        index={step}
        near={near}
        active={!paged || here === 'show'}
        onChoose={(index) => go(first + index)}
      />

      {chain.length > 0 && (
        <Slide id="chain" className="lp-ink">
          <h2 data-lines>Resonance Chain</h2>
          <p data-in>Turn a card to read its node.</p>
          <ChainDeck chain={chain} />
        </Slide>
      )}

      {profile && voices.length > 0 && (
        <Slide id="voices" className="lp-voices">
          <div className="lp-hear">
            <div>
              <h2 data-lines>Hear {character.name}</h2>
              {quote && (
                <p className="lp-quote" data-lines lang="en">
                  “{quote}”
                </p>
              )}
            </div>
            <div className="lp-panel" data-in>
              {/* Mounted only while it is seen, so a line stops when the visitor moves on. */}
              {(!paged || visible.includes('voices')) && <VoicePanel profile={profile} />}
            </div>
          </div>
        </Slide>
      )}

      {keepsakes.length > 0 && (
        <Slide id="keepsakes" className="lp-pale">
          <h2 data-lines>Keepsakes</h2>
          <ul className="lp-keepsakes">
            {keepsakes.map((keepsake) => (
              <li key={keepsake.name} data-scroll>
                {keepsake.picture && (
                  <img src={assetUrl(keepsake.picture)} alt="" loading="lazy" />
                )}
                <h3 lang="en">{keepsake.name}</h3>
                <GameText text={keepsake.text} />
              </li>
            ))}
          </ul>
        </Slide>
      )}

      <Slide id="outro" className="lp-outro">
        <h2 data-lines>More {character.element} Resonators</h2>
        <ul>
          {others.map((other) => (
            <li key={other.id} data-in>
              <Link to={`/resonator/${other.id}/profile`}>
                <Avatar name={other.name} path={`art/faces/${other.id}.webp`} />
                <span lang="en">{other.name}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p data-in>
          <Link to={`/resonator/${character.id}?stage`} className="button">
            View on stage
          </Link>
        </p>
        <Disclaimer />
      </Slide>

      <div className="lp-shards" data-element={character.element} aria-hidden="true">
        {Array.from({ length: 24 }, (_, index) => (
          <i key={index} />
        ))}
      </div>

      {paged && (
        <nav className="lp-dots" aria-label="Slides">
          {stops.map((stop, index) => (
            <button
              key={`${stop.slide} ${stop.name}`}
              type="button"
              aria-label={stop.name}
              aria-current={index === at ? 'step' : undefined}
              onClick={() => go(index)}
            >
              <span aria-hidden="true">{stop.name}</span>
            </button>
          ))}
        </nav>
      )}
      {paged && at < stops.length - 1 && (
        <button type="button" className="pill lp-next" onClick={() => go(at + 1)}>
          Next ↓
        </button>
      )}
    </div>
  )
}

function Page({ character, others }: { character: Character; others: Character[] }) {
  const state = useJson<Profile>(`data/profiles/${character.id}.json`, isProfile)
  const theme = themeOf(character.element)
  useEffect(() => tint(theme), [theme])
  useEffect(() => window.scrollTo(0, 0), [])
  // The loading screen comes only before animated art, and not with reduced motion.
  const [intro, setIntro] = useState<'loading' | 'opening' | 'done'>(() =>
    character.l2d && window.matchMedia(MOTION).matches ? 'loading' : 'done',
  )
  const load = useRef<ArtLoad>({ progress: 0, settled: false })
  const reveal = useCallback(() => setIntro('opening'), [])
  const finish = useCallback(() => setIntro('done'), [])

  return (
    <main
      className="lp"
      style={
        {
          '--el-deep': theme.deep,
          '--el-pale': theme.pale,
          '--el-accent': theme.accent,
        } as CSSProperties
      }
    >
      <nav className="lp-nav">
        <Link to={`/resonator/${character.id}`} className="pill">
          ← Resonator Hall
        </Link>
        <SearchButton />
        <SoundButton />
      </nav>

      {state.status === 'loading' ? (
        <p className="notice">Loading profile…</p>
      ) : (
        <Deck
          character={character}
          profile={state.status === 'ready' ? state.data : null}
          others={others}
          theme={theme}
          held={intro === 'loading'}
          load={load}
        />
      )}

      {intro !== 'done' && (
        <IntroLoader
          character={character}
          theme={theme}
          load={load}
          onReveal={reveal}
          onDone={finish}
        />
      )}
    </main>
  )
}

/** The page of one Resonator, told one screen after another. */
export default function ResonatorProfile() {
  const { id } = useParams()
  const state = useCharacters()
  const characters = state.status === 'ready' ? state.data : []
  const current = characters.find((item) => item.id === id)
  useTitle(current?.name ?? 'Resonator Hall')

  if (state.status === 'loading') return <p className="notice">Loading data…</p>
  if (!current) {
    return (
      <p className="notice" role="alert">
        Character not found. <Link to="/resonator">Back to the Resonator Hall</Link>
      </p>
    )
  }

  return (
    <Page
      key={current.id}
      character={current}
      others={characters.filter(
        (item) => item.element === current.element && item.id !== current.id,
      )}
    />
  )
}
