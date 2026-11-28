import { forwardRef, type MouseEventHandler, type ReactNode } from 'react'
import type { MineralTone } from '../../theme/palette'
import { Glyph } from './Glyph'
import { Working } from './Working'
import styles from './Plaque.module.css'

export type PlaqueKind = 'gold' | 'line' | 'quiet' | 'tonal' | 'danger' | 'dangerLine' | 'on'
export type PlaqueSize = 'small' | 'normal'

export interface PlaqueProps {
  kind: PlaqueKind
  size?: PlaqueSize
  icon?: string
  endIcon?: string
  busy?: boolean
  tone?: MineralTone
  fullWidth?: boolean
  href?: string
  target?: string
  rel?: string
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  title?: string
  className?: string
  ariaCurrent?: 'page' | 'step' | 'location' | 'true'
  ariaExpanded?: boolean
  ariaLabel?: string
  onClick?: MouseEventHandler<HTMLButtonElement | HTMLAnchorElement>
  children?: ReactNode
}

export const Plaque = forwardRef<HTMLButtonElement | HTMLAnchorElement, PlaqueProps>(function Plaque(
  {
    kind,
    size = 'normal',
    icon,
    endIcon,
    busy = false,
    tone,
    fullWidth = false,
    href,
    target,
    rel,
    type = 'button',
    disabled = false,
    title,
    className,
    ariaCurrent,
    ariaExpanded,
    ariaLabel,
    onClick,
    children,
  },
  ref,
) {
  const isDisabled = disabled || busy
  const iconSize = size === 'small' ? 17 : 19
  const ringClass = [
    'l-focus-ring',
    styles.ring,
    size === 'small' ? styles.small : '',
    fullWidth ? styles.fullWidth : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  const plaqueClass = ['l-cut', 'l-pill-56', styles.plaque, styles[kind]].join(' ')

  const body = (
    <span className={styles.inner}>
      {busy ? <Working size={size === 'small' ? 8 : 9} /> : icon ? <Glyph name={icon} size={iconSize} /> : null}
      {children !== undefined && children !== null && <span className={styles.label}>{children}</span>}
      {!busy && endIcon ? <Glyph name={endIcon} size={iconSize} /> : null}
    </span>
  )

  if (href) {
    return (
      <span className={ringClass} data-tone={tone}>
        <a
          ref={ref as React.ForwardedRef<HTMLAnchorElement>}
          href={isDisabled ? undefined : href}
          target={target}
          rel={rel}
          className={plaqueClass}
          title={title}
          aria-disabled={isDisabled || undefined}
          aria-current={ariaCurrent}
          aria-expanded={ariaExpanded}
          aria-label={ariaLabel}
          tabIndex={isDisabled ? -1 : undefined}
          onClick={isDisabled ? (e) => e.preventDefault() : (onClick as MouseEventHandler<HTMLAnchorElement>)}
        >
          {body}
        </a>
      </span>
    )
  }

  return (
    <span className={ringClass} data-tone={tone}>
      <button
        ref={ref as React.ForwardedRef<HTMLButtonElement>}
        type={type}
        disabled={isDisabled}
        className={plaqueClass}
        title={title}
        aria-current={ariaCurrent}
        aria-expanded={ariaExpanded}
        aria-label={ariaLabel}
        onClick={onClick as MouseEventHandler<HTMLButtonElement>}
      >
        {body}
      </button>
    </span>
  )
})
