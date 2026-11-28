import { STORE_MARKS } from '../lib/storeMarks'
import { Glyph } from './lithic/Glyph'

export interface StoreIconProps {
  store: string
  size?: number
  className?: string
}

export function StoreIcon({ store, size = 14, className }: StoreIconProps) {
  const key = store.toLowerCase()
  const path = STORE_MARKS[key as keyof typeof STORE_MARKS]
  if (!path) {
    return <Glyph name={key === 'steam' ? 'sports_esports' : 'folder_special'} size={size} className={className} />
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      className={className}
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d={path} />
    </svg>
  )
}
