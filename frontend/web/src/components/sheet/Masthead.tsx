import { useEffect, useState, type ReactNode } from 'react'
import { useTheme } from '../../theme/palette'
import { useAmbient } from '../../theme/useAmbient'
import { TickRuler } from '../lithic/TickRuler'
import styles from './Masthead.module.css'

export interface MastheadProps {
  index: string
  place: string
  kanji?: string
  leading?: ReactNode
  badge?: ReactNode
  actions?: ReactNode
  scrollProgress?: number | null
}

function formatClock(now: Date, withSeconds: boolean): string {
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  if (!withSeconds) return `${hh}:${mm}`
  const ss = String(now.getSeconds()).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

export function Masthead({
  index,
  place,
  kanji,
  leading,
  badge,
  actions,
  scrollProgress = null,
}: MastheadProps) {
  const gloss = useTheme((s) => s.gloss)
  const ambient = useAmbient()
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    setNow(new Date())
    const timer = window.setInterval(() => setNow(new Date()), ambient ? 1000 : 60_000)
    return () => window.clearInterval(timer)
  }, [ambient])

  return (
    <header className={styles.masthead}>
      <div className={styles.bar}>
        <div className={styles.left}>
          {leading}
          <span className={['l-type-mono l-numeric', styles.section].join(' ')}>§ {index}</span>
          <span className={['l-type-mono l-spaced-caps', styles.place].join(' ')}>{place}</span>
          {gloss && kanji ? (
            <span className={styles.jp} lang="ja">
              {kanji}
            </span>
          ) : null}
          {badge}
        </div>
        <div className={styles.right}>
          <span className={['l-type-mono l-numeric', styles.clock].join(' ')}>
            {formatClock(now, ambient)}
          </span>
          {actions}
        </div>
      </div>
      <TickRuler progress={scrollProgress} />
    </header>
  )
}
