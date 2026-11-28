import styles from './TickRuler.module.css'

export interface TickRulerProps {
  /** Optional scroll fraction from 0 to 1 rendered as a gold gauge mark along the rule. */
  progress?: number | null
  className?: string
}

export function TickRuler({ progress, className }: TickRulerProps) {
  const clamped = typeof progress === 'number' && Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : null
  return (
    <div className={[styles.ruler, className ?? ''].filter(Boolean).join(' ')} aria-hidden="true">
      <div className={styles.line} />
      <span className={styles.tickStart} />
      <span className={styles.tickEnd} />
      {clamped !== null ? (
        <span className={styles.marker} style={{ insetInlineStart: `calc(${(clamped * 100).toFixed(2)}% - 1px)` }} />
      ) : null}
    </div>
  )
}
