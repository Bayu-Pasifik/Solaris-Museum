import { lazy, Suspense, useEffect, useState, type RefObject } from 'react'
import type { Character, Live2d } from '../../lib/characters'
import type { Live2dState } from '../Live2dArt'
import SceneBoundary from '../SceneBoundary'
import Art from './Art'
import type { ArtLoad } from './IntroLoader'
import { useArtDownload } from './useArtDownload'

// The Spine player is big, so it is only loaded for a character that has animated art.
const Live2dArt = lazy(() => import('../Live2dArt'))

/** How long the player may take after the download, before the art counts as failed. */
const PATIENCE = 20_000

type LiveProps = {
  character: Character
  art: Live2d
  load: RefObject<ArtLoad>
}

/**
 * The animated art. The still picture stands in until it plays, and stays when it fails.
 * How far it is goes into "load", for the loading screen.
 */
function LiveArt({ character, art, load }: LiveProps) {
  const { share, done, failed } = useArtDownload(art)
  const [played, setState] = useState<Live2dState>('loading')
  const state = failed ? 'failed' : played

  useEffect(() => {
    if (!done || state !== 'loading') return
    const timer = window.setTimeout(() => setState('failed'), PATIENCE)
    return () => window.clearTimeout(timer)
  }, [done, state])

  useEffect(() => {
    // The download is most of the wait; the last part is the player setting up.
    load.current.progress = done ? 0.95 : share * 0.9
    load.current.settled = state !== 'loading'
  }, [load, share, done, state])

  return (
    <div className="lp-live" data-state={state}>
      <Art id={character.id} className="lp-still" />
      {done && state !== 'failed' && (
        <SceneBoundary message="">
          <Suspense fallback={null}>
            <Live2dArt
              art={art}
              label={`Animated artwork of ${character.name}`}
              onState={setState}
            />
          </Suspense>
        </SceneBoundary>
      )}
    </div>
  )
}

type Props = {
  character: Character
  /** Whether the animated art may play now. */
  play: boolean
  load: RefObject<ArtLoad>
}

/** The artwork of the opening: animated where there is such art and it may play, else still. */
export default function HeroArt({ character, play, load }: Props) {
  const { l2d } = character
  const live = l2d && play

  return (
    <div className={live ? 'lp-hero-art is-live' : 'lp-hero-art'} aria-hidden="true">
      {live ? (
        <LiveArt character={character} art={l2d} load={load} />
      ) : (
        <Art id={character.id} className="lp-still" />
      )}
    </div>
  )
}
