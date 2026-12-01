import { useEffect, useState } from 'react'
import { assetUrl, type Live2d } from '../../lib/characters'

/** The picture files that an atlas names, as paths inside public/. */
async function filesOf(art: Live2d, signal: AbortSignal) {
  const response = await fetch(assetUrl(art.atlas), { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const folder = art.atlas.slice(0, art.atlas.lastIndexOf('/') + 1)
  const pictures = (await response.text())
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /\.(png|webp)$/i.test(line))
  return [art.skeleton, ...pictures.map((name) => folder + name)]
}

/**
 * Downloads the files of an animated art ahead of the player, which then finds them in the
 * cache of the browser. This way it is known how much of them has arrived. "failed" comes
 * true when a file does not arrive; the player then has nothing to start with.
 */
export function useArtDownload(art: Live2d) {
  const [share, setShare] = useState(0)
  const [done, setDone] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    const download = async () => {
      const files = await filesOf(art, signal)
      const responses = await Promise.all(
        files.map((file) => fetch(assetUrl(file), { signal })),
      )
      if (responses.some((response) => !response.ok)) throw new Error('A file is missing')
      const total = responses.reduce(
        (sum, response) => sum + Number(response.headers.get('content-length') ?? 0),
        0,
      )
      let arrived = 0
      await Promise.all(
        responses.map(async (response) => {
          const reader = response.body?.getReader()
          if (!reader) return
          for (let part = await reader.read(); !part.done; part = await reader.read()) {
            arrived += part.value.length
            if (total) setShare(Math.min(1, arrived / total))
          }
        }),
      )
    }

    download().then(
      () => {
        if (!signal.aborted) setDone(true)
      },
      () => {
        if (!signal.aborted) setFailed(true)
      },
    )
    return () => controller.abort()
  }, [art])

  return { share, done, failed }
}
