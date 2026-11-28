import type { ReactNode } from 'react'
import styles from './RegSheet.module.css'

export interface RegSheetProps {
  grid?: boolean
  className?: string
  children: ReactNode
}

export function RegSheet({ grid = true, className, children }: RegSheetProps) {
  return (
    <div className={[styles.sheet, grid ? styles.grid : '', className ?? ''].filter(Boolean).join(' ')}>
      <span className={[styles.corner, styles.tl].join(' ')} aria-hidden="true" />
      <span className={[styles.corner, styles.tr].join(' ')} aria-hidden="true" />
      <span className={[styles.corner, styles.bl].join(' ')} aria-hidden="true" />
      <span className={[styles.corner, styles.br].join(' ')} aria-hidden="true" />
      {children}
    </div>
  )
}
