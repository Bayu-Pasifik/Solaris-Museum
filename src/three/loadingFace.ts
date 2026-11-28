import type { ElementTheme } from '../lib/elements'
import type { Screen } from '../lib/loading'
import { border, fit, HEIGHT, INK, WIDTH, write } from './lettering'

/** The front of a panel in the ring: the picture, and its name below. */
export function drawScreen(
  g: CanvasRenderingContext2D,
  screen: Screen,
  theme: ElementTheme,
  picture?: HTMLImageElement,
) {
  const high = (WIDTH * 9) / 16
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, WIDTH, HEIGHT)
  if (picture) {
    // A picture of another shape fills the space, and its sides are cut.
    const scale = Math.max(WIDTH / picture.width, high / picture.height)
    const width = WIDTH / scale
    const height = high / scale
    g.drawImage(
      picture,
      (picture.width - width) / 2,
      (picture.height - height) / 2,
      width,
      height,
      0,
      0,
      WIDTH,
      high,
    )
  } else {
    g.fillStyle = theme.pale
    g.fillRect(0, 0, WIDTH, high)
  }
  g.fillStyle = INK
  g.fillRect(0, high, WIDTH, 8)
  const width = WIDTH - 70
  const heading = { weight: 'italic 800', size: 54, smallest: 34, width, most: 1 }
  const small = { weight: '600', size: 30, smallest: 28, width, most: 1 }
  write(
    g,
    [
      { ...fit(g, screen.name, heading), color: INK },
      { ...fit(g, screen.wing, small), color: theme.deep },
    ],
    WIDTH / 2,
    (high + HEIGHT) / 2 + 4,
    width,
  )
  border(g)
}

export const CARD = { width: 1280, height: 256 }

/**
 * The card below a billboard, like the foot of a loading screen: one tip, and how far the
 * picture above it has loaded.
 */
export function drawCard(
  g: CanvasRenderingContext2D,
  screen: Screen,
  theme: ElementTheme,
  tip: number,
  percent: number,
) {
  const { width, height } = CARD
  g.fillStyle = INK
  g.fillRect(0, 0, width, height)
  const shown = screen.tips[tip]

  g.textBaseline = 'middle'
  g.textAlign = 'left'
  g.fillStyle = theme.accent
  g.font = "italic 800 44px 'Avenir Next', Nunito, 'Segoe UI', system-ui, sans-serif"
  g.fillText(shown?.title || screen.name, 36, 40, width - 330)
  g.textAlign = 'right'
  g.fillStyle = '#ffffff'
  g.fillText(
    percent < 100 ? `Loading ${percent}%` : `Tip ${tip + 1}/${Math.max(screen.tips.length, 1)}`,
    width - 36,
    40,
    260,
  )

  const text = shown?.text.replace(/<\/?s>/g, '').replace(/\n+/g, ' ') ?? 'No tip on this screen.'
  const style = { weight: '600', size: 32, smallest: 26, width: width - 72, most: 4 }
  write(g, [{ ...fit(g, text, style), color: '#ece9ff' }], width / 2, 147, width - 72)

  g.fillStyle = '#4a4390'
  g.fillRect(36, height - 24, width - 72, 10)
  g.fillStyle = theme.accent
  g.fillRect(36, height - 24, ((width - 72) * percent) / 100, 10)
}
