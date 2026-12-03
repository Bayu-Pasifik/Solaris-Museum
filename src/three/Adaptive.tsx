import { useRef } from 'react'
import { PerformanceMonitor } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'

/**
 * Lowers the pixel ratio of the canvas it sits in while the frame rate is poor, and raises it
 * again when the device keeps up. The canvas starts at the ratio of its dpr prop, so a fast
 * device never notices it.
 */
export default function Adaptive({ max = 2 }: { max?: number }) {
  const setDpr = useThree((state) => state.setDpr)
  const target = useRef<number>(null)
  // A render of the Canvas sets its dpr prop again, so the chosen ratio is applied again here.
  useFrame((state) => {
    if (target.current !== null && state.viewport.dpr !== target.current) setDpr(target.current)
  })
  return (
    <PerformanceMonitor
      // Starts at the top: the canvas begins at the highest ratio its screen allows.
      factor={1}
      onChange={({ factor }) => {
        const top = Math.min(window.devicePixelRatio, max)
        target.current = 1 + (top - 1) * factor
        setDpr(target.current)
      }}
    />
  )
}
