import type { ElementTheme } from '../lib/elements'
import { rarityColor, type Item } from '../lib/items'
import { border, fit, HEIGHT, INK, WIDTH, write } from './lettering'

/** The front of a panel in the ring: the icon of the item, and its name below. */
export function drawItem(
  g: CanvasRenderingContext2D,
  item: Item,
  theme: ElementTheme,
  picture?: HTMLImageElement,
) {
  const high = 400
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, WIDTH, HEIGHT)
  g.fillStyle = theme.pale
  g.fillRect(0, 0, WIDTH, high)
  if (picture) {
    const scale = Math.min((high - 60) / picture.height, (WIDTH - 60) / picture.width)
    const width = picture.width * scale
    const height = picture.height * scale
    g.drawImage(picture, (WIDTH - width) / 2, (high - height) / 2, width, height)
  }
  // A line in the color of the rarity.
  g.fillStyle = rarityColor(item.rarity)
  g.fillRect(0, high - 14, WIDTH, 14)
  g.fillStyle = INK
  g.fillRect(0, high, WIDTH, 8)
  const width = WIDTH - 70
  const heading = { weight: 'italic 800', size: 54, smallest: 34, width, most: 2 }
  const small = { weight: '600', size: 30, smallest: 28, width, most: 1 }
  write(
    g,
    [
      { ...fit(g, item.name, heading), color: INK },
      { ...fit(g, item.type, small), color: theme.deep },
    ],
    WIDTH / 2,
    (high + HEIGHT) / 2 + 4,
    width,
  )
  border(g)
}
