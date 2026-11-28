import type { ReactNode } from 'react'
import type { MineralTone } from '../../theme/palette'
import { Glyph } from './Glyph'
import { Flake } from './Working'
import styles from './Tablet.module.css'

export interface RowListProps {
  ariaLabel?: string
  className?: string
  children: ReactNode
}

export function RowList({ ariaLabel, className, children }: RowListProps) {
  return (
    <div role="list" aria-label={ariaLabel} className={[styles.list, className ?? ''].filter(Boolean).join(' ')}>
      {children}
    </div>
  )
}

export interface GroupHeaderProps {
  label: string
  count?: number
  trailing?: ReactNode
  className?: string
}

export function GroupHeader({ label, count, trailing, className }: GroupHeaderProps) {
  return (
    <div className={[styles.groupHeader, className ?? ''].filter(Boolean).join(' ')}>
      <span className="l-type-group l-spaced-caps">{label}</span>
      {trailing ?? (typeof count === 'number' ? <span className={['l-type-mono l-numeric', styles.groupCount].join(' ')}>{count}</span> : null)}
    </div>
  )
}

export interface TabletProps {
  title: string
  subtitle?: string
  mark?: ReactNode
  icon?: string
  tone?: MineralTone
  selected?: boolean
  compact?: boolean
  progress?: number | null
  trailing?: ReactNode
  badge?: ReactNode
  href?: string
  onClick?: () => void
  className?: string
}

export function Tablet({
  title,
  subtitle,
  mark,
  icon,
  tone,
  selected = false,
  compact = false,
  progress,
  trailing,
  badge,
  href,
  onClick,
  className,
}: TabletProps) {
  const interactive = Boolean(href || onClick)
  const clamped = typeof progress === 'number' && Number.isFinite(progress) ? Math.max(0, Math.min(100, progress)) : null

  const leading = mark ? (
    <span className={styles.mark}>{mark}</span>
  ) : icon ? (
    <span className={styles.mark}>
      <Glyph name={icon} size={20} />
    </span>
  ) : tone ? (
    <span className={styles.mark}>
      <Flake tone={tone} background={selected ? 'var(--lithic-sel)' : 'var(--lithic-stone3)'} />
    </span>
  ) : null

  const copy = (
    <span className={styles.copy}>
      <span className={styles.titleRow}>
        <span className={['l-type-row', styles.title].join(' ')}>{title}</span>
        {badge}
      </span>
      {subtitle ? <span className={['l-type-caption', styles.sub].join(' ')}>{subtitle}</span> : null}
    </span>
  )

  return (
    <div role="listitem" className={['l-focus-ring', styles.ring, className ?? ''].filter(Boolean).join(' ')}>
      <div
        data-tone={tone}
        className={[
          'l-cut',
          styles.tablet,
          compact ? styles.compact : '',
          interactive ? styles.interactive : '',
          selected ? styles.selected : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {href ? (
          <a href={href} className={styles.primary} onClick={onClick}>
            {leading}
            {copy}
          </a>
        ) : onClick ? (
          <button
            type="button"
            aria-current={selected ? 'true' : undefined}
            className={styles.primary}
            onClick={onClick}
          >
            {leading}
            {copy}
          </button>
        ) : (
          <div className={[styles.primary, styles.staticPrimary].join(' ')}>
            {leading}
            {copy}
          </div>
        )}

        {trailing ? <div className={styles.trailing}>{trailing}</div> : null}

        {clamped !== null ? (
          <div className={styles.progressTrack} aria-hidden="true">
            <div className={styles.progressFill} style={{ width: `${clamped}%` }} />
          </div>
        ) : null}
      </div>
    </div>
  )
}
