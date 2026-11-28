import { useTheme } from '../../theme/palette'
import styles from './Folio.module.css'

export interface FolioProps {
  index: string
  kanji?: string
  className?: string
}

export function Folio({ index, kanji, className }: FolioProps) {
  const gloss = useTheme((s) => s.gloss)
  return (
    <div className={[styles.folio, className ?? ''].filter(Boolean).join(' ')} aria-hidden="true">
      <span className={['l-numeric', styles.numeral].join(' ')}>{index}</span>
      {gloss && kanji ? (
        <span className={styles.jp} lang="ja">
          {kanji}
        </span>
      ) : null}
    </div>
  )
}
