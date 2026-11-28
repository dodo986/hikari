import type { CSSProperties } from 'react'

export interface GlyphProps {
  name: string
  size?: number | string
  filled?: boolean
  className?: string
  style?: CSSProperties
  label?: string
}

export function Glyph({ name, size, filled = false, className, style, label }: GlyphProps) {
  const mergedStyle: CSSProperties = {
    ...(size !== undefined ? { fontSize: typeof size === 'number' ? `${size}px` : size } : {}),
    ...(filled ? { fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 24" } : {}),
    ...style,
  }
  return (
    <span
      className={className ? `l-glyph ${className}` : 'l-glyph'}
      style={mergedStyle}
      role={label ? 'img' : undefined}
      aria-hidden={label ? undefined : true}
      aria-label={label}
    >
      {name}
    </span>
  )
}
