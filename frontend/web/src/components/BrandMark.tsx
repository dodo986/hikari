import type { CSSProperties } from 'react'

export interface BrandMarkProps {
  size?: number | string
  className?: string
  style?: CSSProperties
}

export function BrandMark({ size = 24, className, style }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      style={{ display: 'block', flexShrink: 0, ...style }}
      aria-hidden="true"
    >
      <polygon
        points="7,0 25,0 32,7 32,25 25,32 7,32 0,25 0,7"
        fill="var(--lithic-stone2)"
        stroke="var(--lithic-vein)"
        strokeWidth="1.25"
      />
      <polygon
        points="16,5 18.6,13.4 27,16 18.6,18.6 16,27 13.4,18.6 5,16 13.4,13.4"
        fill="var(--lithic-fg)"
      />
      <polygon points="16,12.5 19.5,16 16,19.5 12.5,16" fill="var(--lithic-gold)" />
    </svg>
  )
}
