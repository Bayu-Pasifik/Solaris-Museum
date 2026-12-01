import { gsap, SplitText } from '../../lib/gsap'

/** The words and things of a slide arrive: headings line by line, the rest in a short rise. */
function arrive(timeline: gsap.core.Timeline, slide: Element, at: number) {
  const q = gsap.utils.selector(slide)
  for (const heading of q('[data-lines]')) {
    const split = SplitText.create(heading, { type: 'lines', mask: 'lines' })
    timeline.from(
      split.lines,
      { yPercent: 110, duration: 0.7, ease: 'power4.out', stagger: 0.08 },
      at,
    )
  }
  const things = q('[data-in]')
  if (things.length) {
    timeline.from(
      things,
      { y: 36, autoAlpha: 0, duration: 0.55, ease: 'power3.out', stagger: 0.06 },
      at + 0.1,
    )
  }
  for (const number of q('[data-count]')) {
    timeline.from(
      number,
      { textContent: 0, snap: { textContent: 1 }, duration: 0.9, ease: 'power2.out' },
      at + 0.2,
    )
  }
}

/** The opening of the page: the artwork arrives, then the name, then the rest. */
export function openHero(slide: Element) {
  const q = gsap.utils.selector(slide)
  const name = SplitText.create(q('h1'), { type: 'lines,chars', mask: 'lines' })
  return (
    gsap
      .timeline({ defaults: { ease: 'power4.out' } })
      .from(q('.lp-hero-art'), { xPercent: 16, autoAlpha: 0, duration: 1.2 })
      .from(name.chars, { yPercent: 115, duration: 0.8, stagger: 0.045 }, 0.35)
      .from(q('.lp-title p'), { y: 18, autoAlpha: 0, duration: 0.6, stagger: 0.12 }, '-=0.45')
      // The masks would keep cutting the slant and the shadow of the letters.
      .add(() => name.revert())
  )
}

type Parts = {
  timeline: gsap.core.Timeline
  /** The slide that comes earlier in the page, and the one that comes later. */
  lower: HTMLElement
  upper: HTMLElement
  /** The whole page, for what lies above all slides. */
  page: HTMLElement
}

/**
 * One transition for each slide, played when the visitor comes to it from an earlier one.
 * Going back plays the same one in reverse. At the start the later slide lies on top.
 */
const transitions: Record<string, (parts: Parts) => void> = {
  /** A circle in the color of the element bursts out of the character. */
  element({ timeline, lower, upper }) {
    timeline
      .fromTo(
        upper,
        { clipPath: 'circle(0% at 66% 46%)' },
        { clipPath: 'circle(130% at 66% 46%)', duration: 0.9, ease: 'power3.in' },
      )
      .to(lower, { scale: 1.15, duration: 0.9, ease: 'power2.in' }, 0)
      .from(
        upper.querySelector('p'),
        { scale: 0.3, autoAlpha: 0, duration: 0.7, ease: 'back.out(1.6)' },
        0.55,
      )
  },

  /** Through the name of the element: it grows past the visitor, and the profile is behind. */
  profile({ timeline, lower, upper }) {
    const word = lower.querySelector('.lp-element')
    timeline.set(lower, { zIndex: 3 })
    if (word) timeline.to(word, { scale: 38, duration: 0.95, ease: 'power3.in' }, 0)
    timeline
      .to(lower, { autoAlpha: 0, duration: 0.3 }, 0.7)
      .from(upper.querySelector('.lp-body'), { scale: 0.82, duration: 0.8, ease: 'power3.out' }, 0.7)
    arrive(timeline, upper, 0.8)
  },

  /** A sheet slides up over the slide before, which sinks back. */
  story({ timeline, lower, upper }) {
    timeline
      .fromTo(
        upper,
        { yPercent: 100, borderRadius: '80px 80px 0 0' },
        { yPercent: 0, borderRadius: '0px 0px 0 0', duration: 0.9, ease: 'power4.inOut' },
      )
      .to(lower, { scale: 0.84, autoAlpha: 0.2, duration: 0.9, ease: 'power2.inOut' }, 0)
    arrive(timeline, upper, 0.55)
  },

  /** An iris opens in the middle, and the model lands on its podium. */
  show({ timeline, lower, upper }) {
    timeline
      .fromTo(
        upper,
        { clipPath: 'circle(0% at 50% 50%)' },
        { clipPath: 'circle(75% at 50% 50%)', duration: 0.9, ease: 'power3.inOut' },
      )
      .to(lower, { scale: 0.92, duration: 0.9 }, 0)
      .from(
        upper.querySelector('.lp-viewport'),
        { y: -160, duration: 0.7, ease: 'bounce.out' },
        0.5,
      )
      .from(upper.querySelector('.lp-steps'), { y: 60, autoAlpha: 0, duration: 0.5 }, 0.7)
  },

  /** Shapes of the element cover the screen, and leave the next slide behind. */
  chain({ timeline, upper, page }) {
    const shards = page.querySelectorAll('.lp-shards i')
    const stagger = { amount: 0.22, from: 'random' as const }
    timeline
      .set(upper, { autoAlpha: 0 }, 0)
      .fromTo(
        shards,
        { scale: 0, rotation: -120 },
        { scale: 3.4, rotation: 0, duration: 0.5, ease: 'power2.in', stagger },
        0,
      )
      .set(upper, { autoAlpha: 1 }, 0.74)
      .to(shards, { scale: 0, rotation: 120, duration: 0.5, ease: 'power2.out', stagger }, 0.76)
    arrive(timeline, upper, 0.9)
  },

  /** The last card of the chain grows until it is the whole screen. */
  voices({ timeline, lower, upper }) {
    const card = [...lower.querySelectorAll('.lp-card')].at(-1)?.getBoundingClientRect()
    const screen = upper.getBoundingClientRect()
    const from = card
      ? `inset(${card.top - screen.top}px ${screen.right - card.right}px ` +
        `${screen.bottom - card.bottom}px ${card.left - screen.left}px round 20px)`
      : 'inset(40% 40% 40% 40% round 20px)'
    timeline
      .fromTo(
        upper,
        { clipPath: from },
        { clipPath: 'inset(0px 0px 0px 0px round 0px)', duration: 0.85, ease: 'power4.inOut' },
      )
      .to(lower, { autoAlpha: 0.35, duration: 0.85 }, 0)
    arrive(timeline, upper, 0.6)
  },

  /** A curtain from the side, and then the keepsakes are dealt from one pile. */
  keepsakes({ timeline, lower, upper }) {
    timeline
      .fromTo(upper, { xPercent: 100 }, { xPercent: 0, duration: 0.85, ease: 'power4.inOut' })
      .to(lower, { xPercent: -35, duration: 0.85, ease: 'power4.inOut' }, 0)
    arrive(timeline, upper, 0.55)
    const grid = upper.querySelector<HTMLElement>('.lp-keepsakes')
    if (!grid) return
    const cards = [...grid.children] as HTMLElement[]
    timeline.from(
      cards,
      {
        x: (_, card: HTMLElement) =>
          grid.offsetLeft + grid.offsetWidth / 2 - card.offsetLeft - card.offsetWidth / 2,
        y: (_, card: HTMLElement) => cards[0].offsetTop - card.offsetTop + 180,
        rotation: (index: number) => (index - (cards.length - 1) / 2) * 12,
        autoAlpha: 0,
        duration: 0.8,
        ease: 'back.out(1.3)',
        stagger: 0.12,
      },
      0.7,
    )
  },

  /** The page before lifts away and uncovers the last one. */
  outro({ timeline, lower, upper }) {
    timeline
      .set(lower, { zIndex: 3, boxShadow: '0 24px 60px #1d1a4a66' }, 0)
      .to(lower, { yPercent: -105, duration: 0.95, ease: 'power4.inOut' }, 0)
      .from(upper.querySelector('.lp-body'), { y: 140, scale: 0.9, duration: 0.95 }, 0)
    arrive(timeline, upper, 0.45)
  },
}

/** The transition that leads to the slide "id" from an earlier one. */
export function transition(id: string, parts: Omit<Parts, 'timeline'>) {
  const timeline = gsap.timeline()
  const play = transitions[id]
  if (play) play({ timeline, ...parts })
  else timeline.from(parts.upper, { autoAlpha: 0, duration: 0.6 })
  return timeline
}
