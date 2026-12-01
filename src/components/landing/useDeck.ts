import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { gsap } from '../../lib/gsap'
import { openHero, transition } from './transitions'

/** A wheel or trackpad has come to rest after this many milliseconds without a signal. */
const REST = 220
/** The shortest swipe that counts, in pixels. */
const SWIPE = 50

/** Whether something between the target and the page can still scroll in this direction. */
function canScroll(target: EventTarget | null, page: Element, direction: number) {
  for (let node = target as Element | null; node && node !== page; node = node.parentElement) {
    if (node.scrollHeight <= node.clientHeight + 1) continue
    if (!/auto|scroll/.test(getComputedStyle(node).overflowY)) continue
    const room =
      direction > 0 ? node.scrollHeight - node.clientHeight - node.scrollTop : node.scrollTop
    if (room > 1) return true
  }
  return false
}

/**
 * A page that is shown one screen at a time. A stop is one place to be; several stops in a
 * row can belong to the same slide, which then changes within itself. Without "paged" the
 * slides follow one another in an ordinary page. While "held", a loading screen lies over
 * the page: the opening waits, and nothing moves.
 */
export function useDeck(
  page: RefObject<HTMLElement | null>,
  stops: string[],
  paged: boolean,
  held: boolean,
) {
  const [at, setAt] = useState(0)
  /** The slides that are on the screen: two during a transition, else one. */
  const [visible, setVisible] = useState([stops[0]])
  const current = useRef(0)
  const busy = useRef(false)
  const running = useRef<gsap.Context>(null)
  const list = useRef(stops)
  list.current = stops
  const waiting = useRef(held)
  waiting.current = held
  const opening = useRef<gsap.core.Timeline>(null)

  /** Shows these slides; only the one that is arrived at can be used. */
  const stage = useCallback(
    (shown: string[], usable: string) => {
      for (const slide of page.current!.querySelectorAll<HTMLElement>('[data-slide]')) {
        const id = slide.dataset.slide!
        slide.toggleAttribute('data-on', shown.includes(id))
        slide.inert = id !== usable
        slide.style.zIndex = String(shown.indexOf(id) + 1)
      }
    },
    [page],
  )

  const go = useCallback(
    (next: number) => {
      const from = list.current[current.current]
      const to = list.current[next]
      if (waiting.current || busy.current || to === undefined || next === current.current) return
      const forward = next > current.current
      current.current = next
      const slideOf = (id: string) =>
        page.current!.querySelector<HTMLElement>(`[data-slide="${id}"]`)!

      if (!paged) {
        setAt(next)
        if (from !== to) slideOf(to).scrollIntoView()
        return
      }
      if (from === to) return setAt(next)

      busy.current = true
      // The page renders what the two slides need before the transition measures them.
      flushSync(() => {
        setAt(next)
        setVisible([from, to])
      })
      const [low, high] = forward ? [from, to] : [to, from]
      if (forward) {
        for (const area of slideOf(to).querySelectorAll('[data-scroll]')) area.scrollTop = 0
      }
      stage([low, high], to)

      const finish = () => {
        // Every style of the transition is taken off again.
        running.current?.revert()
        running.current = null
        stage([to], to)
        setVisible([to])
        busy.current = false
      }
      running.current = gsap.context(() => {
        const timeline = transition(high, {
          lower: slideOf(low),
          upper: slideOf(high),
          page: page.current!,
        })
        if (forward) timeline.eventCallback('onComplete', finish)
        else {
          timeline.progress(1).eventCallback('onReverseComplete', finish)
          timeline.timeScale(1.25).reverse()
        }
      }, page.current!)
    },
    [page, paged, stage],
  )

  useLayoutEffect(() => {
    if (!paged) return
    const first = list.current[0]
    stage([first], first)
    const context = gsap.context(() => {
      const hero = page.current!.querySelector(`[data-slide="${first}"]`)!
      opening.current = openHero(hero).pause()
    }, page.current!)
    return () => {
      context.revert()
      running.current?.revert()
      busy.current = false
    }
  }, [page, paged, stage])

  useEffect(() => {
    if (!held) opening.current?.play()
  }, [held, paged])

  useEffect(() => {
    if (!paged) return
    const element = page.current!
    const step = (direction: number) => go(current.current + direction)

    let last = 0
    const wheel = (event: WheelEvent) => {
      const direction = Math.sign(event.deltaY)
      // One turn of the wheel, with all that a trackpad sends after it, is one step.
      const rested = event.timeStamp - last > REST
      last = event.timeStamp
      if (!direction || event.ctrlKey || canScroll(event.target, element, direction)) return
      event.preventDefault()
      if (rested) step(direction)
    }

    let start: { x: number; y: number; up: boolean; down: boolean } | null = null
    const touchStart = (event: TouchEvent) => {
      const { clientX: x, clientY: y } = event.touches[0]
      start =
        event.touches.length === 1
          ? {
              x,
              y,
              up: canScroll(event.target, element, -1),
              down: canScroll(event.target, element, 1),
            }
          : null
    }
    const touchEnd = (event: TouchEvent) => {
      if (!start) return
      const dx = event.changedTouches[0].clientX - start.x
      const dy = start.y - event.changedTouches[0].clientY
      // A sideways move turns the model.
      const swipe = Math.abs(dy) > SWIPE && Math.abs(dy) > Math.abs(dx) * 1.3
      if (swipe && !(dy > 0 ? start.down : start.up)) step(Math.sign(dy))
      start = null
    }

    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      // Keys typed elsewhere, such as in the search, are not for the slides.
      if (target !== document.body && !element.contains(target)) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return
      // The space bar presses the button or opens the text that has the focus.
      if (event.key === ' ' && /^(BUTTON|SUMMARY|A)$/.test(target.tagName)) return
      const forward = ['ArrowDown', 'PageDown', ' '].includes(event.key)
      const back = ['ArrowUp', 'PageUp'].includes(event.key)
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        return go(event.key === 'Home' ? 0 : list.current.length - 1)
      }
      const direction = forward ? (event.shiftKey ? -1 : 1) : back ? -1 : 0
      if (!direction || canScroll(target, element, direction)) return
      event.preventDefault()
      step(direction)
    }

    element.addEventListener('wheel', wheel, { passive: false })
    element.addEventListener('touchstart', touchStart, { passive: true })
    element.addEventListener('touchend', touchEnd, { passive: true })
    window.addEventListener('keydown', key)
    return () => {
      element.removeEventListener('wheel', wheel)
      element.removeEventListener('touchstart', touchStart)
      element.removeEventListener('touchend', touchEnd)
      window.removeEventListener('keydown', key)
    }
  }, [page, paged, go])

  return { at, visible, go }
}
