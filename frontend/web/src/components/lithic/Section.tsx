import type { ReactNode } from 'react'
import styles from './Section.module.css'

export interface SectionProps {
  id?: string
  index?: string
  kicker?: string
  title: string
  summary?: string
  actions?: ReactNode
  className?: string
  children: ReactNode
}

export function Section({ id, index, kicker, title, summary, actions, className, children }: SectionProps) {
  return (
    <section id={id} className={[styles.section, className ?? ''].filter(Boolean).join(' ')}>
      <header className={styles.head}>
        {index || kicker ? (
          <div className={styles.eyebrow}>
            <span className={['l-type-mono l-spaced-caps', styles.kicker].join(' ')}>
              {index ? <span className={styles.index}>{index}</span> : null}
              {index && kicker ? <span aria-hidden="true">/</span> : null}
              {kicker ? <span>{kicker}</span> : null}
            </span>
          </div>
        ) : null}
        <div className={styles.titleRow}>
          <h2 className={['l-type-section', styles.title].join(' ')}>{title}</h2>
          {actions ? <div>{actions}</div> : null}
        </div>
        {summary ? <p className={['l-type-body', styles.summary].join(' ')}>{summary}</p> : null}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  )
}
