import type { ElementTheme } from '../lib/elements'
import { noteOf, type Dialogue } from '../lib/dialogues'
import { border, fit, HEIGHT, INK, WIDTH, write } from './lettering'

/** The front of a panel in the ring: a line of the group in a balloon, and who is heard. */
export function drawDialogue(g: CanvasRenderingContext2D, dialogue: Dialogue, theme: ElementTheme) {
  const high = 400
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, WIDTH, HEIGHT)
  g.fillStyle = theme.pale
  g.fillRect(0, 0, WIDTH, high)

  g.beginPath()
  g.roundRect(46, 40, WIDTH - 92, 290, 56)
  g.moveTo(170, 328)
  g.lineTo(150, 378)
  g.lineTo(250, 328)
  g.fillStyle = '#ffffff'
  g.strokeStyle = INK
  g.lineWidth = 8
  g.lineJoin = 'round'
  g.stroke()
  g.fill()
  const wide = WIDTH - 160
  const quote = fit(g, dialogue.quote, { weight: '700', size: 50, smallest: 32, width: wide, most: 5 })
  write(g, [{ ...quote, color: INK }], WIDTH / 2, 185, wide)

  g.fillStyle = theme.accent
  g.fillRect(0, high - 14, WIDTH, 14)
  g.fillStyle = INK
  g.fillRect(0, high, WIDTH, 8)
  const width = WIDTH - 70
  const heading = { weight: 'italic 800', size: 52, smallest: 34, width, most: 2 }
  const small = { weight: '600', size: 30, smallest: 28, width, most: 1 }
  write(
    g,
    [
      { ...fit(g, dialogue.name, heading), color: INK },
      { ...fit(g, noteOf(dialogue), small), color: theme.deep },
    ],
    WIDTH / 2,
    (high + HEIGHT) / 2 + 4,
    width,
  )
  border(g)
}
