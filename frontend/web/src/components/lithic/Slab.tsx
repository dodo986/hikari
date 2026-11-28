import type { ReactNode } from 'react'
import type { MineralTone } from '../../theme/palette'
import styles from './Slab.module.css'

export interface SlabProps {
  title?: string
  subtitle?: string
  actions?: ReactNode
  below?: ReactNode
  tone?: MineralTone
  compact?: boolean
  className?: string
  children?: ReactNode
}

export function Slab({ title, subtitle, actions, below, tone, compact = false, className, children }: SlabProps) {
  return (
    <section
      className={[
        'l-cut',
        styles.slab,
        tone && tone !== 'idle' ? styles.toned : '',
        compact ? styles.compact : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-tone={tone}
    >
      {title || subtitle || actions ? (
        <header className={styles.header}>
          <div className={styles.headingGroup}>
            {title ? <h3 className={['l-type-title', styles.title].join(' ')}>{title}</h3> : null}
            {subtitle ? <p className={['l-type-body', styles.subtitle].join(' ')}>{subtitle}</p> : null}
          </div>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </header>
      ) : null}
      {children ? <div className={styles.body}>{children}</div> : null}
      {below ? <div className={styles.below}>{below}</div> : null}
    </section>
  )
}
