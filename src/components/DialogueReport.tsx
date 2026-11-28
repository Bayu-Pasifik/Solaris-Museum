import { useJson } from '../lib/characters'
import { isTalks, noteOf, type Dialogue, type Talks } from '../lib/dialogues'

/** One group: everything that it says, one talk after the other. */
export default function DialogueReport({ dialogue }: { dialogue: Dialogue }) {
  // The page makes a new report for every group, so the path stays the same.
  const state = useJson<Talks>(`data/dialogues/${dialogue.id}.json`, isTalks)

  return (
    <section className="card dossier reader" aria-label={`Dialogue of ${dialogue.name}`}>
      <h2 lang="en">{dialogue.name}</h2>
      <p className="how">
        <bdi lang="en">{dialogue.wing}</bdi>
        {' · '}
        {noteOf(dialogue)}
      </p>

      <div className="panel">
        {state.status === 'loading' ? (
          <p className="notice">Loading talks…</p>
        ) : state.status === 'error' ? (
          <p className="notice" role="alert">
            Could not load the talks ({state.message}).
          </p>
        ) : (
          state.data.talks.map((talk, index) => (
            <article key={index} className="talk">
              <h3>Talk {index + 1}</h3>
              <ul lang="en">
                {talk.map((line, at) => (
                  <li key={at}>
                    {/* A name is written once over the lines that follow each other. */}
                    {line.speaker && line.speaker !== talk[at - 1]?.speaker && (
                      <b>{line.speaker}</b>
                    )}
                    <p>{line.text}</p>
                  </li>
                ))}
              </ul>
            </article>
          ))
        )}
      </div>
    </section>
  )
}
