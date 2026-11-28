import { useRef, useState, type ReactNode } from 'react'
import type { PageSpec } from '../../theme/registry'
import { Colophon } from './Colophon'
import { Masthead } from './Masthead'
import { RegSheet } from './RegSheet'
import styles from './SheetPage.module.css'

export interface SheetPageProps {
  spec: PageSpec
  place?: string
  kanji?: string
  leading?: ReactNode
  badge?: ReactNode
  actions?: ReactNode
  aboveInner?: ReactNode
  children: ReactNode
}

export function SheetPage({
  spec,
  place,
  kanji,
  leading,
  badge,
  actions,
  aboveInner,
  children,
}: SheetPageProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [progress, setProgress] = useState<number | null>(null)

  const handleScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const max = el.scrollHeight - el.clientHeight
    setProgress(max > 16 ? el.scrollTop / max : null)
  }

  return (
    <div ref={scrollRef} className={['l-scroll', styles.scrollPane].join(' ')} onScroll={handleScroll}>
      <RegSheet>
        <Masthead
          index={spec.index}
          place={place ?? spec.place}
          kanji={kanji ?? spec.kanji}
          leading={leading}
          badge={badge}
          actions={actions}
          scrollProgress={progress}
        />
        {aboveInner}
        <div className={styles.inner}>{children}</div>
        <Colophon code={spec.code} motto={spec.motto} kanji={kanji ?? spec.kanji} />
      </RegSheet>
    </div>
  )
}

export interface SplitSheetPageProps {
  spec: PageSpec
  place?: string
  kanji?: string
  badge?: ReactNode
  actions?: ReactNode
  listPane: ReactNode
  workPane: ReactNode
}

export function SplitSheetPage({
  spec,
  place,
  kanji,
  badge,
  actions,
  listPane,
  workPane,
}: SplitSheetPageProps) {
  return (
    <div className={styles.splitShell}>
      <RegSheet>
        <Masthead
          index={spec.index}
          place={place ?? spec.place}
          kanji={kanji ?? spec.kanji}
          badge={badge}
          actions={actions}
        />
        <div className={styles.splitBody}>
          <div className={['l-scroll', styles.splitList].join(' ')}>{listPane}</div>
          <div className={['l-scroll', styles.splitWork].join(' ')}>
            {workPane}
            <Colophon code={spec.code} motto={spec.motto} kanji={kanji ?? spec.kanji} />
          </div>
        </div>
      </RegSheet>
    </div>
  )
}
