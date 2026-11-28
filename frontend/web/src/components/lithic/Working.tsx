import type { CSSProperties } from 'react'
import type { MineralTone } from '../../theme/palette'
import styles from './Working.module.css'

export interface FlakeProps {
  tone?: MineralTone
  fraction?: number
  background?: string
  className?: string
  label?: string
}

export function Flake({ tone = 'idle', fraction = 1, background, className, label }: FlakeProps) {
  const clamped = Math.max(0, Math.min(1, fraction))
  const style = {
    '--l-fraction': String(clamped),
    ...(background ? { '--l-flake-background': background } : {}),
  } as CSSProperties

  return (
    <span
      className={className ? `l-flake ${className}` : 'l-flake'}
      data-tone={tone}
      style={style}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  )
}

export interface WorkingProps {
  active?: boolean
  size?: number
  tone?: MineralTone
  className?: string
  label?: string
}

export function Working({ active = true, size = 9, tone, className, label }: WorkingProps) {
  const style = { '--working-size': `${size}px` } as CSSProperties
  return (
    <span
      className={[styles.working, active ? styles.active : '', className ?? ''].filter(Boolean).join(' ')}
      style={style}
      data-tone={tone}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <span className={styles.flake} />
      <span className={styles.flake} />
      <span className={styles.flake} />
    </span>
  )
}
