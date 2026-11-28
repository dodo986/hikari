import type { ReactNode } from 'react'
import { Glyph } from './Glyph'
import styles from './Empty.module.css'

export interface EmptyProps {
  icon?: string
  title: string
  body?: string
  action?: ReactNode
  className?: string
}

export function Empty({ icon = 'layers', title, body, action, className }: EmptyProps) {
  return (
    <div className={[styles.empty, className ?? ''].filter(Boolean).join(' ')}>
      <div className={['l-cut', styles.frame].join(' ')} aria-hidden="true">
        <Glyph name={icon} size={30} />
      </div>
      <h2 className={['l-type-section', styles.title].join(' ')}>{title}</h2>
      {body ? <p className={['l-type-body', styles.body].join(' ')}>{body}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  )
}
