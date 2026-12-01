import { useEffect, useRef, useState } from 'react'
import { SpinePlayer } from '@esotericsoftware/spine-player'
import '@esotericsoftware/spine-player/dist/spine-player.css'
import { assetUrl, type Live2d } from '../lib/characters'

export type Live2dState = 'loading' | 'ready' | 'failed'

type Props = {
  art: Live2d
  label: string
  /** Told when the art starts to play, or fails to. */
  onState?: (state: Live2dState) => void
}

/** The animated splash art. Render it with the character id as key. */
export default function Live2dArt({ art, label, onState }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<Live2dState>('loading')

  useEffect(() => onState?.(state), [state, onState])

  useEffect(() => {
    if (!host.current) return
    // The player fills the element it gets, so each run gets a new one.
    const box = host.current.appendChild(document.createElement('div'))
    const player = new SpinePlayer(box, {
      binaryUrl: assetUrl(art.skeleton),
      atlasUrl: assetUrl(art.atlas),
      alpha: true,
      backgroundColor: '#00000000',
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      showControls: false,
      showLoading: false,
      // The picture is wide, so it gets the whole stage.
      viewport: { padLeft: '0%', padRight: '0%', padTop: '0%', padBottom: '0%' },
      success: (loaded) => {
        // Without a chosen animation the player shows the setup pose and stands still.
        const { animations } = loaded.skeleton!.data
        const idle = animations.find((item) => item.name === 'idle') ?? animations[0]
        if (idle) {
          loaded.setAnimation(idle.name)
          loaded.play()
        }
        setState('ready')
      },
      error: (_, message) => {
        console.error(message)
        setState('failed')
      },
    })
    // The pictures are stored without premultiplied alpha, and the screen and multiply layers
    // of the art then show their transparent pixels as white blocks. The GPU is asked to
    // premultiply them when the pictures arrive, which is after this line.
    const gl = player.context?.gl
    gl?.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)

    return () => {
      const canvas = box.querySelector('canvas')
      // A player whose files did not load is only half built, and throws while it is
      // disposed of. That error would take the whole page down.
      try {
        player.dispose()
      } catch (error) {
        console.warn(error)
      }
      // Browsers allow only a few WebGL contexts, so this one is given back at once.
      canvas?.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext()
      box.remove()
    }
  }, [art])

  return (
    <div className="live2d" role="img" aria-label={label} data-state={state}>
      <div ref={host} />
      {state === 'loading' && <p className="notice">Loading L2D…</p>}
      {state === 'failed' && (
        <p className="notice" role="alert">
          L2D failed to load.
        </p>
      )}
    </div>
  )
}
