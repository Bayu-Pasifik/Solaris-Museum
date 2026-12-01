import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'

gsap.registerPlugin(useGSAP, SplitText)

/** Visitors who ask for reduced motion get the page without any of these animations. */
export const MOTION = '(prefers-reduced-motion: no-preference)'

export { gsap, SplitText, useGSAP }
