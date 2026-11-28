import type { ReactNode } from 'react'
import { useT } from '../../i18n/t'
import { Plaque } from './Plaque'
import styles from './SettingRow.module.css'

export interface SettingRowProps {
  label: string
  detail?: string
  changed?: boolean
  changedLabel?: string
  onReset?: () => void
  resetLabel?: string
  className?: string
  children: ReactNode
}

export function SettingRow({
  label,
  detail,
  changed = false,
  changedLabel,
  onReset,
  resetLabel,
  className,
  children,
}: SettingRowProps) {
  const t = useT()
  return (
    <div className={[styles.row, className ?? ''].filter(Boolean).join(' ')}>
      <div className={styles.copy}>
        <div className={styles.titleLine}>
          <span className={['l-type-row', styles.label].join(' ')}>{label}</span>
          {changed ? (
            <span className={['l-type-mono l-spaced-caps', styles.changed].join(' ')}>
              {changedLabel ?? t('Changed')}
            </span>
          ) : null}
          {changed && onReset ? (
            <Plaque kind="quiet" size="small" icon="undo" onClick={onReset}>
              {resetLabel ?? t('Reset')}
            </Plaque>
          ) : null}
        </div>
        {detail ? <p className={['l-type-detail', styles.detail].join(' ')}>{detail}</p> : null}
      </div>
      <div className={styles.trailing}>{children}</div>
    </div>
  )
}
