import { assetUrl } from '../lib/characters'
import { useTerms } from '../lib/glossary'
import { rarityColor, type Item } from '../lib/items'
import GameText from './GameText'

/** One item: its icon, what it does and what the game tells about it. */
export default function ItemReport({ item }: { item: Item }) {
  const terms = useTerms()
  const seen = new Set<number>()

  return (
    <section className="card dossier reader" aria-label={`Item ${item.name}`}>
      <h2 lang="en">{item.name}</h2>
      <p className="how">
        <bdi lang="en">{item.type}</bdi>
        {' · '}
        {item.rarity}★{' · '}
        <bdi lang="en">{item.wing}</bdi>
      </p>

      <div className="panel">
        <img
          className="item-icon"
          src={assetUrl(item.picture)}
          alt=""
          style={{ borderColor: rarityColor(item.rarity) }}
        />
        {item.effect && <GameText text={terms.link(item.effect, seen)} terms={terms.byId} />}
        {item.story && (
          <article>
            <h3>Story</h3>
            <GameText text={terms.link(item.story, seen)} terms={terms.byId} />
          </article>
        )}
        {item.from && (
          <article>
            <h3>Where to find it</h3>
            <ul lang="en">
              {item.from.map((place) => (
                <li key={place}>{place}</li>
              ))}
            </ul>
          </article>
        )}
        {!item.effect && !item.story && <p className="notice">The game tells nothing about it.</p>}
      </div>
    </section>
  )
}
