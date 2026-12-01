import { useState } from 'react'
import { assetUrl } from '../../lib/characters'
import type { ChainNode } from '../../lib/profiles'
import { Struck } from '../GameText'

/** The Resonance Chain as cards that turn over. */
export default function ChainDeck({ chain }: { chain: ChainNode[] }) {
  const [turned, setTurned] = useState<number[]>([])

  const turn = (index: number) =>
    setTurned(
      turned.includes(index) ? turned.filter((item) => item !== index) : [...turned, index],
    )

  return (
    <ol className="lp-chain">
      {chain.map((node, index) => {
        const open = turned.includes(index)
        return (
          <li key={node.name} data-in>
            <button
              type="button"
              className="lp-card"
              aria-pressed={open}
              onClick={() => turn(index)}
            >
              <span className="lp-front" aria-hidden={open}>
                {node.icon && <img src={assetUrl(node.icon)} alt="" loading="lazy" />}
                <small>Node {index + 1}</small>
                <b lang="en">{node.name}</b>
              </span>
              <span className="lp-back" aria-hidden={!open} data-scroll lang="en">
                <Struck>{node.description}</Struck>
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
