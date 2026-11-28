import { forwardRef, type MouseEventHandler } from 'react'
import type { MineralTone } from '../../theme/palette'
import { Glyph } from './Glyph'
import { Working } from './Working'
import type { PlaqueKind, PlaqueSize } from './Plaque'
import styles from './Plaque.module.css'

export interface IconPlaqueProps {
  kind: PlaqueKind
  icon: string
  label: string
  size?: PlaqueSize
  busy?: boolean
  tone?: MineralTone
  disabled?: boolean
  title?: string
  className?: string
  onClick?: MouseEventHandler<HTMLButtonElement>
}

export const IconPlaque = forwardRef<HTMLButtonElement, IconPlaqueProps>(function IconPlaque(
  { kind, icon, label, size = 'normal', busy = false, tone, disabled = false, title, className, onClick },
  ref,
) {
  const isDisabled = disabled || busy
  const iconSize = size === 'small' ? 18 : 20
  const ringClass = [
    'l-focus-ring',
    styles.ring,
    styles.iconOnly,
    size === 'small' ? styles.small : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <span className={ringClass} data-tone={tone}>
      <button
        ref={ref}
        type="button"
        disabled={isDisabled}
        className={['l-cut', 'l-pill-56', styles.plaque, styles[kind]].join(' ')}
        aria-label={label}
        title={title ?? label}
        onClick={onClick}
      >
        <span className={styles.inner}>
          {busy ? <Working size={size === 'small' ? 7 : 8} /> : <Glyph name={icon} size={iconSize} />}
        </span>
      </button>
    </span>
  )
})
