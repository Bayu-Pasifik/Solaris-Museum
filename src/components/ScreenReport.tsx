import { assetUrl } from '../lib/characters'
import { useTerms } from '../lib/glossary'
import type { Screen } from '../lib/loading'
import GameText from './GameText'

/** One loading screen: its whole picture, and the tips that the game shows on it. */
export default function ScreenReport({ screen }: { screen: Screen }) {
  const terms = useTerms()
  const seen = new Set<number>()
  const picture = assetUrl(screen.picture)

  return (
    <section className="card dossier reader" aria-label={`Loading screen ${screen.name}`}>
      <h2 lang="en">{screen.name}</h2>
      <p className="how">
        <bdi lang="en">{screen.wing}</bdi>
        {' · '}
        {screen.tips.length} {screen.tips.length === 1 ? 'tip' : 'tips'}
      </p>

      <div className="panel">
        <a href={picture} target="_blank" rel="noreferrer" title="Open the picture">
          <img src={picture} alt={`Loading screen: ${screen.name}`} />
        </a>
        {screen.tips.map((tip, index) => (
          <article key={index}>
            <h3 lang="en">{tip.title}</h3>
            <GameText text={terms.link(tip.text, seen)} terms={terms.byId} />
          </article>
        ))}
        {screen.tips.length === 0 && <p className="notice">This screen has no tip.</p>}
      </div>
    </section>
  )
}
