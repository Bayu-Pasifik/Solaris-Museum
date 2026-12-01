import { lazy, Suspense } from 'react'
import type { Character } from '../../lib/characters'
import SceneBoundary from '../SceneBoundary'
import Art from './Art'

// The Spine player is big, so it is only loaded for a character that has animated art.
const Live2dArt = lazy(() => import('../Live2dArt'))

type Props = {
  character: Character
  /** Whether the animated art may play now. */
  play: boolean
}

/**
 * The artwork of the opening. Animated art takes the place of the still picture as soon as it
 * plays; until then, and when it fails, the still picture stays.
 */
export default function HeroArt({ character, play }: Props) {
  const { l2d } = character

  return (
    <div className={l2d && play ? 'lp-hero-art is-live' : 'lp-hero-art'} aria-hidden="true">
      <Art id={character.id} className="lp-still" />
      {l2d && play && (
        <SceneBoundary message="">
          <Suspense fallback={null}>
            <Live2dArt art={l2d} label={`Animated artwork of ${character.name}`} />
          </Suspense>
        </SceneBoundary>
      )}
    </div>
  )
}
