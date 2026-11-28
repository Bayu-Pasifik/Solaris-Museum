/* The speech balloons that float over the folk of the Chatter Market, painted on canvases. */

import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import type { ElementTheme } from '../lib/elements'
import { fit, INK, write } from './lettering'

export const BALLOON = { width: 1024, height: 560 }
/** Where the body of the balloon ends and its tail begins. */
const BODY = 470

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return { g: canvas.getContext('2d')!, texture }
}

/** The outline of a balloon with its tail, which points down at "tip". */
function outline(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  round: number,
  tip: number,
  tail: number,
) {
  const right = x + width
  const low = y + height
  const root = Math.min(Math.max(tip, x + round + 60), right - round - 60)
  g.beginPath()
  g.moveTo(x + round, y)
  g.arcTo(right, y, right, low, round)
  g.arcTo(right, low, x, low, round)
  g.lineTo(root + 46, low)
  g.lineTo(tip, low + tail)
  g.lineTo(root - 34, low)
  g.arcTo(x, low, x, y, round)
  g.arcTo(x, y, right, y, round)
  g.closePath()
}

export type Said = {
  speaker: string | undefined
  text: string
  /** Which talk of the group this is, and how many there are. */
  talk: string
  /** Where the speaker stands under the balloon: -1 left, 1 right. */
  from: number
}

function paintSaid(g: CanvasRenderingContext2D, said: Said, theme: ElementTheme) {
  const { width, height } = BALLOON
  g.clearRect(0, 0, width, height)
  const tip = width / 2 + said.from * 270
  // The hard shadow of the page, and the balloon on it.
  outline(g, 34, 62, width - 52, BODY - 62, 70, tip + 14, 78)
  g.fillStyle = theme.accent
  g.fill()
  outline(g, 18, 46, width - 52, BODY - 62, 70, tip, 78)
  g.fillStyle = '#ffffff'
  g.fill()
  g.strokeStyle = INK
  g.lineWidth = 10
  g.lineJoin = 'round'
  g.stroke()

  const middle = width / 2 - 8
  const wide = width - 150
  const line = fit(g, said.text, { weight: '700', size: 66, smallest: 38, width: wide, most: 5 })
  write(g, [{ ...line, color: INK }], middle, 232, wide)

  g.textBaseline = 'middle'
  g.textAlign = 'right'
  g.fillStyle = theme.deep
  g.font = "600 30px 'Avenir Next', Nunito, 'Segoe UI', system-ui, sans-serif"
  g.fillText(said.talk, width - 100, BODY - 52)

  // The name of the speaker, on a tag over the top edge.
  if (said.speaker) {
    const name = fit(g, said.speaker, { weight: 'italic 800', size: 46, smallest: 30, width: 560, most: 1 })
    g.font = name.font
    const long = Math.min(g.measureText(name.lines[0]).width, 560) + 64
    g.beginPath()
    g.roundRect(70, 8, long, 78, 39)
    g.fillStyle = theme.deep
    g.fill()
    g.stroke()
    g.fillStyle = '#ffffff'
    g.textAlign = 'center'
    g.fillText(name.lines[0], 70 + long / 2, 49, 560)
  }
}

/** The balloon of the group that is listened to. It is painted again for every line. */
export function useBalloon(said: Said, theme: ElementTheme) {
  const face = useMemo(() => surface(BALLOON.width, BALLOON.height), [])
  useEffect(() => () => face.texture.dispose(), [face])
  useEffect(() => {
    paintSaid(face.g, said, theme)
    face.texture.needsUpdate = true
  }, [face, said.speaker, said.text, said.talk, said.from, theme])
  return face.texture
}

/** A small balloon with three dots: someone is talking over there. */
export function useDots(color: string) {
  const texture = useMemo(() => {
    const { g, texture } = surface(160, 128)
    outline(g, 8, 8, 140, 84, 40, 52, 26)
    g.fillStyle = '#ffffff'
    g.fill()
    g.strokeStyle = INK
    g.lineWidth = 7
    g.lineJoin = 'round'
    g.stroke()
    g.fillStyle = color
    for (const x of [46, 78, 110]) {
      g.beginPath()
      g.arc(x, 50, 12, 0, Math.PI * 2)
      g.fill()
    }
    return texture
  }, [color])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}
