import { useT } from '../../i18n/t'
import { useTheme } from '../../theme/palette'
import { Code39 } from '../lithic/Code39'
import { TickRuler } from '../lithic/TickRuler'
import styles from './Colophon.module.css'

export interface ColophonProps {
  code: string
  motto: string
  kanji?: string
  showHints?: boolean
}

export function Colophon({ code, motto, kanji, showHints = true }: ColophonProps) {
  const t = useT()
  const gloss = useTheme((s) => s.gloss)

  return (
    <footer className={styles.colophon}>
      <TickRuler />
      <div className={styles.grid}>
        <div className={styles.left}>
          <span className="l-type-mono l-spaced-caps">{code}</span>
          <span className={['l-type-caption', styles.motto].join(' ')}>{motto}</span>
          {gloss && kanji ? (
            <span className={styles.kanji} lang="ja">
              {kanji}
            </span>
          ) : null}
        </div>
        <div className={styles.right}>
          {showHints ? (
            <span className={['l-type-mono-sm', styles.keys].join(' ')}>
              {t('/ search · Ctrl+Z undo · Esc back')}
            </span>
          ) : null}
          <Code39 value={code} height={18} className={styles.barcode} />
        </div>
      </div>
    </footer>
  )
}
