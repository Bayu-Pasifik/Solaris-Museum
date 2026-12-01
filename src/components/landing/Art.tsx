import { useState } from 'react'
import { assetUrl } from '../../lib/characters'

/** The still splash art of a character. It disappears when its file is missing. */
export default function Art({ id, className }: { id: string; className: string }) {
  const [missing, setMissing] = useState(false)
  if (missing) return null
  return (
    <img
      className={className}
      src={assetUrl(`art/${id}.webp`)}
      alt=""
      onError={() => setMissing(true)}
    />
  )
}
